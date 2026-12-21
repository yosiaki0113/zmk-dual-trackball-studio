using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using Windows.Devices.Bluetooth;
using Windows.Devices.Bluetooth.GenericAttributeProfile;
using Windows.Devices.Enumeration;
using Windows.Foundation;
using Windows.Storage.Streams;

class ZmkWinBleBridge {
    static readonly Guid STUDIO_SERVICE_UUID = new Guid("00000000-0196-6107-c967-c5cfb1c2482a");
    static readonly Guid STUDIO_CHAR_UUID = new Guid("00000001-0196-6107-c967-c5cfb1c2482a");
    static readonly object OutLock = new object();

    static Task<T> Await<T>(IAsyncOperation<T> op) {
        var tcs = new TaskCompletionSource<T>();
        op.Completed = (info, status) => {
            if (status == AsyncStatus.Completed) {
                try { tcs.TrySetResult(info.GetResults()); }
                catch (Exception ex) { tcs.TrySetException(ex); }
            } else if (status == AsyncStatus.Canceled) {
                tcs.TrySetCanceled();
            } else {
                tcs.TrySetException(info.ErrorCode ?? new Exception("WinRT async error: " + status));
            }
        };
        return tcs.Task;
    }

    static string JsonEscape(string s) {
        if (s == null) return "";
        var sb = new StringBuilder(s.Length + 8);
        foreach (char c in s) {
            switch (c) {
                case '\\': sb.Append("\\\\"); break;
                case '"': sb.Append("\\\""); break;
                case '\r': sb.Append("\\r"); break;
                case '\n': sb.Append("\\n"); break;
                case '\t': sb.Append("\\t"); break;
                default:
                    if (c < 0x20) sb.AppendFormat("\\u{0:x4}", (int)c);
                    else sb.Append(c);
                    break;
            }
        }
        return sb.ToString();
    }

    static void EmitJson(string json) {
        lock (OutLock) {
            Console.WriteLine(json);
            Console.Out.Flush();
        }
    }

    static int Main(string[] args) {
        Console.OutputEncoding = new UTF8Encoding(false);
        Console.InputEncoding = new UTF8Encoding(false);

        if (args.Length == 0) {
            EmitJson("{\"type\":\"error\",\"error\":\"Missing command (list|connect)\"}");
            return 1;
        }

        try {
            if (args[0] == "list") {
                return ListDevicesAsync().GetAwaiter().GetResult();
            }
            if (args[0] == "connect" && args.Length >= 2) {
                return ConnectAsync(args[1]).GetAwaiter().GetResult();
            }
            EmitJson("{\"type\":\"error\",\"error\":\"Invalid arguments\"}");
            return 1;
        } catch (Exception ex) {
            EmitJson("{\"type\":\"error\",\"error\":\"" + JsonEscape(ex.Message) + "\"}");
            return 1;
        }
    }

    class DeviceEntry {
        public string Id;
        public string Name;
        public bool Connected;
        public bool HasStudioService;
        public string CharProps;
    }

    static async Task<DeviceEntry> InspectDeviceAsync(DeviceInformation info) {
        var entry = new DeviceEntry {
            Id = info.Id ?? "",
            Name = string.IsNullOrWhiteSpace(info.Name) ? "Unknown BLE Device" : info.Name,
            Connected = false,
            HasStudioService = false,
            CharProps = ""
        };
        BluetoothLEDevice le = null;
        GattDeviceService svc = null;
        try {
            le = await Await(BluetoothLEDevice.FromIdAsync(info.Id));
            if (le == null) return entry;
            if (!string.IsNullOrWhiteSpace(le.Name)) entry.Name = le.Name;
            entry.Connected = le.ConnectionStatus == BluetoothConnectionStatus.Connected;
            if (entry.Connected) {
                GattDeviceServicesResult svcRes = null;
                bool uncachedFailed = false;
                try {
                    svcRes = await Await(le.GetGattServicesForUuidAsync(STUDIO_SERVICE_UUID, BluetoothCacheMode.Uncached));
                } catch {
                    uncachedFailed = true;
                }
                if (uncachedFailed || svcRes == null) {
                    svcRes = await Await(le.GetGattServicesForUuidAsync(STUDIO_SERVICE_UUID));
                }
                if (svcRes != null && svcRes.Status == GattCommunicationStatus.Success && svcRes.Services.Count > 0) {
                    svc = svcRes.Services[0];
                    entry.HasStudioService = true;
                    try {
                        var chRes = await Await(svc.GetCharacteristicsForUuidAsync(STUDIO_CHAR_UUID));
                        if (chRes.Status == GattCommunicationStatus.Success && chRes.Characteristics.Count > 0) {
                            entry.CharProps = chRes.Characteristics[0].CharacteristicProperties.ToString();
                        }
                    } catch { }
                }
            }
        } catch {
            // Device may be unreachable or sleeping; keep basic info.
        } finally {
            if (svc != null) try { svc.Dispose(); } catch { }
            if (le != null) try { le.Dispose(); } catch { }
        }
        return entry;
    }

    static async Task<int> ListDevicesAsync() {
        var selector = BluetoothLEDevice.GetDeviceSelectorFromPairingState(true);
        var infos = await Await(DeviceInformation.FindAllAsync(selector));
        var tasks = new List<Task<DeviceEntry>>();
        foreach (var info in infos) {
            tasks.Add(InspectDeviceAsync(info));
        }
        var results = await Task.WhenAll(tasks);
        var sorted = results
            .OrderByDescending(d => d.HasStudioService)
            .ThenByDescending(d => d.Connected)
            .ThenBy(d => d.Name, StringComparer.OrdinalIgnoreCase)
            .ToList();

        var sb = new StringBuilder();
        sb.Append("{\"ok\":true,\"devices\":[");
        for (int i = 0; i < sorted.Count; i++) {
            var d = sorted[i];
            if (i > 0) sb.Append(',');
            sb.Append("{\"id\":\"").Append(JsonEscape(d.Id)).Append('"')
              .Append(",\"name\":\"").Append(JsonEscape(d.Name)).Append('"')
              .Append(",\"connected\":").Append(d.Connected ? "true" : "false")
              .Append(",\"hasStudioService\":").Append(d.HasStudioService ? "true" : "false")
              .Append(",\"charProps\":\"").Append(JsonEscape(d.CharProps)).Append("\"}");
        }
        sb.Append("]}");
        EmitJson(sb.ToString());
        return 0;
    }

    static string ExtractJsonStringField(string line, string key) {
        string needle = "\"" + key + "\":\"";
        int idx = line.IndexOf(needle, StringComparison.Ordinal);
        if (idx < 0) return null;
        int start = idx + needle.Length;
        int end = line.IndexOf('"', start);
        if (end < 0) return null;
        return line.Substring(start, end - start);
    }

    static int ExtractJsonIntField(string line, string key) {
        string needle = "\"" + key + "\":";
        int idx = line.IndexOf(needle, StringComparison.Ordinal);
        if (idx < 0) return 0;
        int start = idx + needle.Length;
        int end = start;
        while (end < line.Length && (char.IsDigit(line[end]) || line[end] == '-')) end++;
        int val;
        return int.TryParse(line.Substring(start, end - start), out val) ? val : 0;
    }

    // Battery Service (0x180F). ZMK's central reports its own level in one
    // service; with CONFIG_ZMK_SPLIT_BLE_CENTRAL_BATTERY_LEVEL_PROXY=y a second
    // one holds a level per split peripheral, described as "Peripheral <n>".
    class BatteryItem {
        public GattCharacteristic Ch;
        public string Label = "";
        public int Level = -1;
    }

    static readonly object BatteryLock = new object();

    static void EmitBattery(List<BatteryItem> items) {
        var sb = new StringBuilder();
        sb.Append("{\"type\":\"battery\",\"levels\":[");
        lock (BatteryLock) {
            bool first = true;
            foreach (var it in items) {
                if (it.Level < 0) continue;
                if (!first) sb.Append(",");
                first = false;
                sb.Append("{\"label\":\"" + JsonEscape(it.Label) + "\",\"level\":" + it.Level + "}");
            }
        }
        sb.Append("]}");
        EmitJson(sb.ToString());
    }

    static async Task<int> ReadBatteryLevelAsync(GattCharacteristic ch) {
        try {
            var res = await Await(ch.ReadValueAsync(BluetoothCacheMode.Uncached));
            if (res == null || res.Status != GattCommunicationStatus.Success || res.Value == null || res.Value.Length == 0) return -1;
            var reader = DataReader.FromBuffer(res.Value);
            return reader.ReadByte();
        } catch {
            return -1;
        }
    }

    static async Task<string> ReadUserDescriptionAsync(GattCharacteristic ch) {
        try {
            var dRes = await Await(ch.GetDescriptorsForUuidAsync(GattDescriptorUuids.CharacteristicUserDescription));
            if (dRes == null || dRes.Status != GattCommunicationStatus.Success || dRes.Descriptors.Count == 0) return "";
            var vRes = await Await(dRes.Descriptors[0].ReadValueAsync(BluetoothCacheMode.Uncached));
            if (vRes == null || vRes.Status != GattCommunicationStatus.Success || vRes.Value == null || vRes.Value.Length == 0) return "";
            var reader = DataReader.FromBuffer(vRes.Value);
            var bytes = new byte[vRes.Value.Length];
            reader.ReadBytes(bytes);
            return Encoding.UTF8.GetString(bytes).TrimEnd('\0');
        } catch {
            return "";
        }
    }

    // Runs until the token is cancelled. Battery problems never end the session.
    static async Task MonitorBatteryAsync(BluetoothLEDevice le, List<GattDeviceService> keepServices, CancellationToken token) {
        var items = new List<BatteryItem>();
        try {
            GattDeviceServicesResult svcRes = null;
            try {
                svcRes = await Await(le.GetGattServicesForUuidAsync(GattServiceUuids.Battery, BluetoothCacheMode.Uncached));
            } catch { svcRes = null; }
            if (svcRes == null || svcRes.Status != GattCommunicationStatus.Success || svcRes.Services.Count == 0) {
                try {
                    svcRes = await Await(le.GetGattServicesForUuidAsync(GattServiceUuids.Battery));
                } catch { svcRes = null; }
            }
            if (svcRes == null || svcRes.Status != GattCommunicationStatus.Success) return;

            foreach (var bs in svcRes.Services) {
                lock (BatteryLock) { keepServices.Add(bs); }
                GattCharacteristicsResult chRes = null;
                try {
                    chRes = await Await(bs.GetCharacteristicsForUuidAsync(GattCharacteristicUuids.BatteryLevel));
                } catch { chRes = null; }
                if (chRes == null || chRes.Status != GattCommunicationStatus.Success) continue;
                foreach (var c in chRes.Characteristics) {
                    var item = new BatteryItem();
                    item.Ch = c;
                    item.Label = await ReadUserDescriptionAsync(c);
                    items.Add(item);
                }
            }
            if (items.Count == 0) return;

            foreach (var it in items) {
                it.Level = await ReadBatteryLevelAsync(it.Ch);
            }
            EmitBattery(items);

            foreach (var it in items) {
                var captured = it;
                captured.Ch.ValueChanged += (sender, ev) => {
                    try {
                        var buf = ev.CharacteristicValue;
                        if (buf == null || buf.Length == 0) return;
                        var reader = DataReader.FromBuffer(buf);
                        int lvl = reader.ReadByte();
                        lock (BatteryLock) { captured.Level = lvl; }
                        EmitBattery(items);
                    } catch { }
                };
                try {
                    if (captured.Ch.CharacteristicProperties.HasFlag(GattCharacteristicProperties.Notify)) {
                        await Await(captured.Ch.WriteClientCharacteristicConfigurationDescriptorAsync(
                            GattClientCharacteristicConfigurationDescriptorValue.Notify));
                    }
                } catch { }
            }

            // Slow poll in case notifications are not delivered (Windows may own the CCCD).
            while (!token.IsCancellationRequested) {
                try {
                    await Task.Delay(60000, token);
                } catch (TaskCanceledException) {
                    break;
                }
                bool changed = false;
                foreach (var it in items) {
                    int lvl = await ReadBatteryLevelAsync(it.Ch);
                    if (lvl < 0) continue;
                    lock (BatteryLock) {
                        if (it.Level != lvl) { it.Level = lvl; changed = true; }
                    }
                }
                if (changed) EmitBattery(items);
            }
        } catch { }
    }

    static async Task<int> ConnectAsync(string deviceId) {
        BluetoothLEDevice le = null;
        GattDeviceService svc = null;
        GattSession session = null;
        GattCharacteristic ch = null;
        var cts = new CancellationTokenSource();
        var batteryServices = new List<GattDeviceService>();

        try {
            le = await Await(BluetoothLEDevice.FromIdAsync(deviceId));
            if (le == null) {
                EmitJson("{\"type\":\"error\",\"error\":\"指定されたBluetoothデバイスが見つかりません。\"}");
                return 1;
            }

            // Keep the BLE link up while we look for the Studio service.
            // Right after the device list scan (which opens and disposes its own handle)
            // Windows is often still re-establishing the link, so the first GATT lookup
            // can fail (Unreachable / AccessDenied / empty result) even though a second
            // attempt a moment later succeeds. Hold the connection and retry with a
            // short backoff instead of failing on the first try.
            try {
                session = await Await(GattSession.FromDeviceIdAsync(le.BluetoothDeviceId));
                if (session != null) session.MaintainConnection = true;
            } catch { }

            bool serviceFound = false;
            string lastStatus = "";
            int[] retryDelaysMs = new int[] { 0, 300, 700, 1200, 2000 };
            for (int attempt = 0; attempt < retryDelaysMs.Length && ch == null; attempt++) {
                if (retryDelaysMs[attempt] > 0) await Task.Delay(retryDelaysMs[attempt]);

                if (svc == null) {
                    GattDeviceServicesResult svcRes = null;
                    try {
                        svcRes = await Await(le.GetGattServicesForUuidAsync(STUDIO_SERVICE_UUID, BluetoothCacheMode.Uncached));
                    } catch { svcRes = null; }
                    if (svcRes == null || svcRes.Status != GattCommunicationStatus.Success || svcRes.Services.Count == 0) {
                        try {
                            svcRes = await Await(le.GetGattServicesForUuidAsync(STUDIO_SERVICE_UUID));
                        } catch { svcRes = null; }
                    }
                    if (svcRes == null || svcRes.Status != GattCommunicationStatus.Success || svcRes.Services.Count == 0) {
                        lastStatus = svcRes == null ? "Exception" : (svcRes.Status.ToString() + "/services=" + svcRes.Services.Count);
                        continue;
                    }
                    svc = svcRes.Services[0];
                    serviceFound = true;
                }

                GattCharacteristicsResult chRes = null;
                try {
                    chRes = await Await(svc.GetCharacteristicsForUuidAsync(STUDIO_CHAR_UUID, BluetoothCacheMode.Uncached));
                } catch { chRes = null; }
                if (chRes == null || chRes.Status != GattCommunicationStatus.Success || chRes.Characteristics.Count == 0) {
                    try {
                        chRes = await Await(svc.GetCharacteristicsForUuidAsync(STUDIO_CHAR_UUID));
                    } catch { chRes = null; }
                }
                if (chRes != null && chRes.Status == GattCommunicationStatus.Success && chRes.Characteristics.Count > 0) {
                    ch = chRes.Characteristics[0];
                } else {
                    lastStatus = chRes == null ? "Exception" : (chRes.Status.ToString() + "/characteristics=" + chRes.Characteristics.Count);
                    // The service handle can go stale while the link reconnects; fetch a fresh one next time.
                    try { svc.Dispose(); } catch { }
                    svc = null;
                }
            }

            if (ch == null) {
                if (!serviceFound) {
                    EmitJson("{\"type\":\"error\",\"error\":\"ZMK Studio BLEサービスが見つかりません。キーボードの電源・接続状態と CONFIG_ZMK_STUDIO=y を確認してください。 (" + JsonEscape(lastStatus) + ")\"}");
                } else {
                    EmitJson("{\"type\":\"error\",\"error\":\"ZMK Studio RPC Characteristic が見つかりません。キーボードを近づけて、もう一度お試しください。 (" + JsonEscape(lastStatus) + ")\"}");
                }
                return 1;
            }

            int maxPayload = 20;
            try {
                if (session == null) {
                    session = await Await(GattSession.FromDeviceIdAsync(le.BluetoothDeviceId));
                }
                if (session != null && session.MaxPduSize > 23) {
                    maxPayload = Math.Min(session.MaxPduSize - 3, 180);
                }
            } catch { }

            ch.ValueChanged += (sender, ev) => {
                try {
                    var buf = ev.CharacteristicValue;
                    if (buf == null || buf.Length == 0) return;
                    var reader = DataReader.FromBuffer(buf);
                    var data = new byte[buf.Length];
                    reader.ReadBytes(data);
                    EmitJson("{\"type\":\"data\",\"b64\":\"" + Convert.ToBase64String(data) + "\"}");
                } catch { }
            };

            le.ConnectionStatusChanged += (sender, obj) => {
                if (sender.ConnectionStatus == BluetoothConnectionStatus.Disconnected) {
                    EmitJson("{\"type\":\"disconnected\",\"reason\":\"Bluetooth接続が切断されました。\"}");
                    cts.Cancel();
                }
            };

            var props = ch.CharacteristicProperties;
            var cccdVal = props.HasFlag(GattCharacteristicProperties.Indicate)
                ? GattClientCharacteristicConfigurationDescriptorValue.Indicate
                : GattClientCharacteristicConfigurationDescriptorValue.Notify;

            var cccd = await Await(ch.WriteClientCharacteristicConfigurationDescriptorAsync(cccdVal));
            if (cccd != GattCommunicationStatus.Success) {
                EmitJson("{\"type\":\"error\",\"error\":\"BLE通知(Indicate/Notify)の有効化に失敗しました: " + cccd + "\"}");
                return 1;
            }

            var writeOpt = props.HasFlag(GattCharacteristicProperties.WriteWithoutResponse)
                ? GattWriteOption.WriteWithoutResponse
                : GattWriteOption.WriteWithResponse;

            EmitJson(
                "{\"type\":\"ready\",\"name\":\"" + JsonEscape(le.Name ?? "BLE ZMK Keyboard") +
                "\",\"maxPayload\":" + maxPayload +
                ",\"writeMode\":\"" + (writeOpt == GattWriteOption.WriteWithoutResponse ? "withoutResponse" : "withResponse") + "\"}"
            );

            var batteryTask = Task.Run(() => MonitorBatteryAsync(le, batteryServices, cts.Token));

            // Command loop reading JSON lines from stdin
            var readTask = Task.Run(async () => {
                string line;
                while (!cts.IsCancellationRequested && (line = Console.ReadLine()) != null) {
                    line = line.Trim();
                    if (line.Length == 0) continue;
                    string cmd = ExtractJsonStringField(line, "cmd");
                    if (cmd == "disconnect") {
                        cts.Cancel();
                        break;
                    }
                    if (cmd == "write") {
                        int reqId = ExtractJsonIntField(line, "id");
                        string b64 = ExtractJsonStringField(line, "b64");
                        try {
                            byte[] all = Convert.FromBase64String(b64 ?? "");
                            for (int offset = 0; offset < all.Length; offset += maxPayload) {
                                int len = Math.Min(maxPayload, all.Length - offset);
                                byte[] chunk = new byte[len];
                                System.Buffer.BlockCopy(all, offset, chunk, 0, len);
                                var writer = new DataWriter();
                                writer.WriteBytes(chunk);
                                var buf = writer.DetachBuffer();
                                var status = await Await(ch.WriteValueAsync(buf, writeOpt));
                                if (status != GattCommunicationStatus.Success) {
                                    throw new Exception("BLE書き込み失敗: " + status);
                                }
                            }
                            EmitJson("{\"type\":\"writeAck\",\"id\":" + reqId + ",\"ok\":true}");
                        } catch (Exception ex) {
                            EmitJson("{\"type\":\"writeAck\",\"id\":" + reqId + ",\"ok\":false,\"error\":\"" + JsonEscape(ex.Message) + "\"}");
                        }
                    }
                }
                cts.Cancel();
            });

            try {
                await Task.Delay(Timeout.Infinite, cts.Token);
            } catch (TaskCanceledException) { }

            return 0;
        } finally {
            if (ch != null) {
                try {
                    Await(ch.WriteClientCharacteristicConfigurationDescriptorAsync(
                        GattClientCharacteristicConfigurationDescriptorValue.None)).Wait(1500);
                } catch { }
            }
            lock (BatteryLock) {
                foreach (var bs in batteryServices) {
                    try { bs.Dispose(); } catch { }
                }
            }
            if (session != null) try { session.Dispose(); } catch { }
            if (svc != null) try { svc.Dispose(); } catch { }
            if (le != null) try { le.Dispose(); } catch { }
        }
    }
}
