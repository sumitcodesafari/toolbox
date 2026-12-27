using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Security.Principal;
using System.Text;
using System.Threading;

namespace FastScanner
{
    internal static class NativeMethods
    {
        public const int FIND_FIRST_EX_LARGE_FETCH = 2;
        public const uint FILE_ATTRIBUTE_DIRECTORY = 0x10;
        public const uint FILE_ATTRIBUTE_SPARSE_FILE = 0x200;
        public const uint FILE_ATTRIBUTE_REPARSE_POINT = 0x400;
        public const uint FILE_ATTRIBUTE_COMPRESSED = 0x800;
        public const uint FILE_ATTRIBUTE_OFFLINE = 0x1000;
        public const uint FILE_ATTRIBUTE_RECALL_ON_OPEN = 0x40000;
        public const uint FILE_ATTRIBUTE_RECALL_ON_DATA_ACCESS = 0x400000;
        public static readonly IntPtr INVALID_HANDLE_VALUE = new IntPtr(-1);

        public const uint GENERIC_READ = 0x80000000;
        public const uint FILE_READ_ATTRIBUTES = 0x80;
        public const uint FILE_SHARE_READ = 1;
        public const uint FILE_SHARE_WRITE = 2;
        public const uint FILE_SHARE_DELETE = 4;
        public const uint OPEN_EXISTING = 3;
        public const uint FILE_FLAG_SEQUENTIAL_SCAN = 0x08000000;
        public const uint FSCTL_GET_NTFS_VOLUME_DATA = 0x00090064;
        public const uint FSCTL_GET_RETRIEVAL_POINTERS = 0x00090073;

        public enum FINDEX_INFO_LEVELS { FindExInfoStandard = 0, FindExInfoBasic = 1 }
        public enum FINDEX_SEARCH_OPS { FindExSearchNameMatch = 0 }

        [StructLayout(LayoutKind.Sequential)]
        public struct FILETIME { public uint dwLowDateTime; public uint dwHighDateTime; }

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        public struct WIN32_FIND_DATAW
        {
            public uint dwFileAttributes;
            public FILETIME ftCreationTime;
            public FILETIME ftLastAccessTime;
            public FILETIME ftLastWriteTime;
            public uint nFileSizeHigh;
            public uint nFileSizeLow;
            public uint dwReserved0;
            public uint dwReserved1;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)]
            public string cFileName;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 14)]
            public string cAlternateFileName;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct NTFS_VOLUME_DATA_BUFFER
        {
            public long VolumeSerialNumber;
            public long NumberSectors;
            public long TotalClusters;
            public long FreeClusters;
            public long TotalReserved;
            public uint BytesPerSector;
            public uint BytesPerCluster;
            public uint BytesPerFileRecordSegment;
            public uint ClustersPerFileRecordSegment;
            public long MftValidDataLength;
            public long MftStartLcn;
            public long Mft2StartLcn;
            public long MftZoneStart;
            public long MftZoneEnd;
        }

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        public static extern IntPtr FindFirstFileExW(
            string lpFileName, FINDEX_INFO_LEVELS fInfoLevelId, out WIN32_FIND_DATAW lpFindFileData,
            FINDEX_SEARCH_OPS fSearchOp, IntPtr lpSearchFilter, int dwAdditionalFlags);

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        public static extern bool FindNextFileW(IntPtr hFindFile, out WIN32_FIND_DATAW lpFindFileData);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern bool FindClose(IntPtr hFindFile);

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        public static extern uint GetCompressedFileSizeW(string lpFileName, out uint lpFileSizeHigh);

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        public static extern bool DeleteFileW(string lpFileName);

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        public static extern bool RemoveDirectoryW(string lpPathName);

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        public static extern bool SetFileAttributesW(string lpFileName, uint dwFileAttributes);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern bool SetFileInformationByHandle(
            IntPtr hFile,
            int FileInformationClass,
            ref uint lpFileInformation,
            uint dwBufferSize);

        public const uint DELETE_ACCESS = 0x00010000;
        public const uint FILE_FLAG_OPEN_REPARSE_POINT = 0x00200000;
        public const uint FILE_FLAG_BACKUP_SEMANTICS = 0x02000000;
        public const int FileDispositionInfoEx = 21;
        public const uint FILE_DISPOSITION_FLAG_DELETE = 0x00000001;
        public const uint FILE_DISPOSITION_FLAG_POSIX_SEMANTICS = 0x00000002;

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        public struct SHFILEOPSTRUCTW
        {
            public IntPtr hwnd;
            public uint wFunc;
            public string pFrom;
            public string pTo;
            public ushort fFlags;
            [MarshalAs(UnmanagedType.Bool)]
            public bool fAnyOperationsAborted;
            public IntPtr hNameMappings;
            public string lpszProgressTitle;
        }

        [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
        public static extern int SHFileOperationW(ref SHFILEOPSTRUCTW FileOp);

        public const uint FILE_ATTRIBUTE_NORMAL = 0x80;
        public const uint FO_DELETE = 0x0003;
        public const ushort FOF_SILENT = 0x0004;
        public const ushort FOF_NOCONFIRMATION = 0x0010;
        public const ushort FOF_ALLOWUNDO = 0x0040;
        public const ushort FOF_NOERRORUI = 0x0400;

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        public static extern IntPtr CreateFileW(
            string lpFileName, uint dwDesiredAccess, uint dwShareMode, IntPtr lpSecurityAttributes,
            uint dwCreationDisposition, uint dwFlagsAndAttributes, IntPtr hTemplateFile);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern bool CloseHandle(IntPtr hObject);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern bool DeviceIoControl(
            IntPtr hDevice, uint dwIoControlCode, IntPtr lpInBuffer, uint nInBufferSize,
            IntPtr lpOutBuffer, uint nOutBufferSize, out uint lpBytesReturned, IntPtr lpOverlapped);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern bool SetFilePointerEx(
            IntPtr hFile, long liDistanceToMove, out long lpNewFilePointer, uint dwMoveMethod);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern bool ReadFile(
            IntPtr hFile, byte[] lpBuffer, uint nNumberOfBytesToRead, out uint lpNumberOfBytesRead, IntPtr lpOverlapped);

        [StructLayout(LayoutKind.Sequential)]
        public struct RM_UNIQUE_PROCESS
        {
            public int dwProcessId;
            public System.Runtime.InteropServices.ComTypes.FILETIME ProcessStartTime;
        }

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        public struct RM_PROCESS_INFO
        {
            public RM_UNIQUE_PROCESS Process;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 256)] public string strAppName;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 64)] public string strServiceShortName;
            public int ApplicationType;
            public uint AppStatus;
            public uint TSSessionId;
            [MarshalAs(UnmanagedType.Bool)] public bool bRestartable;
        }

        [DllImport("rstrtmgr.dll", CharSet = CharSet.Unicode)]
        public static extern int RmStartSession(out uint pSessionHandle, int dwSessionFlags, string strSessionKey);
        [DllImport("rstrtmgr.dll")]
        public static extern int RmEndSession(uint pSessionHandle);
        [DllImport("rstrtmgr.dll", CharSet = CharSet.Unicode)]
        public static extern int RmRegisterResources(uint pSessionHandle, uint nFiles, string[] rgsFilenames, uint nApplications, IntPtr rgApplications, uint nServices, string[] rgsServiceNames);
        [DllImport("rstrtmgr.dll")]
        public static extern int RmGetList(uint dwSessionHandle, out uint pnProcInfoNeeded, ref uint pnProcInfo, [In, Out] RM_PROCESS_INFO[] rgAffectedApps, ref uint lpdwRebootReasons);
    }

    internal sealed class FileEntry
    {
        public string Name;
        public string FullPath;
        public long Size;
        public string Extension;
        public int CategoryId;
        public long ModifiedMs;
    }

    internal sealed class DirNode
    {
        public string Name;
        public string FullPath;
        public long ModifiedMs;
        public int Depth;
        public long DirectFileBytes;
        public int DirectFileCount;
        public long TotalBytes;
        public int TotalFiles;
        public int TotalFolders;
        public List<DirNode> SubDirs = new List<DirNode>();
        public List<FileEntry> TopFiles = new List<FileEntry>();
        public string Error;
    }

    internal struct MftExtent
    {
        public long VcnStart;
        public long VcnCount;
        public long LcnStart;
    }

    internal struct MftNodeInfo
    {
        public long ParentRecord;
        public string Name;
        public long Size;
        public long ModifiedMs;
        public bool IsDir;
        public bool InUse;
        public bool IsReparse;
    }

    internal sealed class SafeCleanupCandidate
    {
        public DirNode Dir;
        public FileEntry File;
        public long Size;
        public string CategoryLabel;
        public string Reason;
        public string Confidence;
    }

    internal static class Program
    {
        private static readonly string[] CategoryNames = new string[]
        {
            "video", "image", "audio", "document", "archive", "code", "executable", "system", "other"
        };

        private static readonly Dictionary<string, int> ExtCategory = BuildExtMap();

        private static Dictionary<string, int> BuildExtMap()
        {
            var m = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
            string[] video = { ".mp4", ".mkv", ".avi", ".mov", ".wmv", ".flv", ".webm", ".m4v", ".mpeg", ".mpg" };
            string[] image = { ".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".bmp", ".ico", ".tiff", ".heic", ".raw", ".psd" };
            string[] audio = { ".mp3", ".wav", ".flac", ".aac", ".ogg", ".m4a", ".wma" };
            string[] doc = { ".pdf", ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx", ".txt", ".md", ".csv", ".rtf", ".epub" };
            string[] arch = { ".zip", ".rar", ".7z", ".tar", ".gz", ".bz2", ".xz", ".iso", ".img" };
            string[] code = { ".ts", ".tsx", ".js", ".jsx", ".py", ".rs", ".go", ".java", ".c", ".cpp", ".h", ".cs", ".json", ".yaml", ".yml", ".toml", ".xml", ".html", ".css", ".scss", ".sql", ".sh", ".ps1", ".lock", ".map" };
            string[] exe = { ".exe", ".msi", ".bat", ".cmd", ".appx", ".msix", ".dll" };
            string[] sys = { ".sys", ".drv", ".tmp", ".log", ".dmp", ".dat", ".ini", ".reg", ".vhdx", ".vmdk" };

            foreach (var e in video) m[e] = 0;
            foreach (var e in image) m[e] = 1;
            foreach (var e in audio) m[e] = 2;
            foreach (var e in doc) m[e] = 3;
            foreach (var e in arch) m[e] = 4;
            foreach (var e in code) m[e] = 5;
            foreach (var e in exe) m[e] = 6;
            foreach (var e in sys) m[e] = 7;
            return m;
        }

        private static int FastGetCategory(string name, out string extLower)
        {
            int dot = name.LastIndexOf('.');
            if (dot <= 0 || dot >= name.Length - 1) { extLower = ""; return 8; }
            int extLen = name.Length - dot;
            if (extLen > 10) { extLower = ""; return 8; }
            extLower = name.Substring(dot).ToLowerInvariant();
            int cat;
            return ExtCategory.TryGetValue(extLower, out cat) ? cat : 8;
        }

        private static long FileTimeToUnixMs(NativeMethods.FILETIME ft)
        {
            long winFileTime = ((long)ft.dwHighDateTime << 32) | ft.dwLowDateTime;
            if (winFileTime <= 0) return 0;
            return (winFileTime / 10000L) - 11644473600000L;
        }

        private static long WinTimeToUnixMs(long winFileTime)
        {
            if (winFileTime <= 0) return 0;
            return (winFileTime / 10000L) - 11644473600000L;
        }

        private static string ToExtendedPath(string path)
        {
            if (path.StartsWith(@"\\?\")) return path;
            if (path.StartsWith(@"\\")) return @"\\?\UNC\" + path.Substring(2);
            return @"\\?\" + path;
        }

        private static bool IsAdministrator()
        {
            try
            {
                var id = WindowsIdentity.GetCurrent();
                var principal = new WindowsPrincipal(id);
                return principal.IsInRole(WindowsBuiltInRole.Administrator);
            }
            catch { return false; }
        }

        private static long GetPhysicalSizeIfNeeded(string extFullPath, uint attrs, long logicalSize)
        {
            if ((attrs & (NativeMethods.FILE_ATTRIBUTE_RECALL_ON_DATA_ACCESS |
                          NativeMethods.FILE_ATTRIBUTE_RECALL_ON_OPEN |
                          NativeMethods.FILE_ATTRIBUTE_OFFLINE |
                          NativeMethods.FILE_ATTRIBUTE_SPARSE_FILE |
                          NativeMethods.FILE_ATTRIBUTE_COMPRESSED)) != 0)
            {
                uint high;
                uint low = NativeMethods.GetCompressedFileSizeW(extFullPath, out high);
                if (low == 0xFFFFFFFF && Marshal.GetLastWin32Error() != 0)
                {
                    return (attrs & (NativeMethods.FILE_ATTRIBUTE_RECALL_ON_DATA_ACCESS | NativeMethods.FILE_ATTRIBUTE_OFFLINE)) != 0 ? 0 : logicalSize;
                }
                return ((long)high << 32) | low;
            }
            return logicalSize;
        }

        private static List<SafeCleanupCandidate> CollectSafeCleanup(List<DirNode> dirs, List<FileEntry> topFiles)
        {
            var raw = new List<SafeCleanupCandidate>();
            const long minDirBytes = 1024L * 1024L; // 1 MB

            for (int i = 0; i < dirs.Count; i++)
            {
                var d = dirs[i];
                if (d.Depth == 0 || d.TotalBytes < minDirBytes || string.IsNullOrEmpty(d.FullPath)) continue;

                string name = d.Name ?? "";
                string lowPath = d.FullPath.ToLowerInvariant();
                string lowName = name.ToLowerInvariant();

                // Never recommend core OS or Program Files directories (e.g. C:\Program Files\nodejs\node_modules)
                if (lowPath.Contains(@"\windows\system32") || lowPath.Contains(@"\windows\syswow64") ||
                    lowPath.Contains(@"\windows\winsxs") || lowPath.EndsWith(@"\windows") ||
                    lowPath.Contains(@"\program files\") || lowPath.Contains(@"\program files (x86)\") ||
                    lowPath.EndsWith(@"\program files") || lowPath.EndsWith(@"\program files (x86)"))
                    continue;

                string catLabel = null;
                string reason = null;
                string conf = "SAFE";

                if (lowName == "$recycle.bin")
                {
                    catLabel = "Recycle Bin";
                    reason = "Files already moved to Recycle Bin that still occupy disk space.";
                }
                else if (lowPath.EndsWith(@"\windows\temp") || lowPath.EndsWith(@"\appdata\local\temp") ||
                         (lowName == "temp" && (lowPath.Contains(@"\appdata\") || lowPath.Contains(@"\windows\"))))
                {
                    catLabel = "Temporary Files";
                    reason = "Windows/app temporary files safe to clear (in-use files are protected).";
                }
                else if (lowPath.EndsWith(@"\windows\softwaredistribution\download"))
                {
                    catLabel = "Windows Update Cache";
                    reason = "Downloaded Windows Update installers that can be safely cleared.";
                }
                else if (lowPath.EndsWith(@"\appdata\local\crashdumps") || lowPath.EndsWith(@"\windows\minidump") || lowName == "crashdumps")
                {
                    catLabel = "Crash Dumps";
                    reason = "Diagnostic crash dump files no longer needed for normal operation.";
                }
                else if (lowName == "cache" || lowName == "code cache" || lowName == "gpucache" ||
                         lowName == "dawncache" || lowName == "shadercache" || lowName == "cachestorage" ||
                         lowName == "npm-cache" || lowName == "_cacache" || lowName == "v3-cache" ||
                         lowPath.EndsWith(@"\pip\cache") || lowPath.EndsWith(@"\yarn\cache"))
                {
                    catLabel = "App / Browser Cache";
                    reason = "Cached data that apps and browsers regenerate automatically when needed.";
                }
                else if (lowName == "node_modules" || lowName == "__pycache__" || lowName == ".pytest_cache" ||
                         lowName == ".next" || lowName == ".nuxt" || lowName == ".vite" ||
                         lowName == ".turbo" || lowName == "coverage")
                {
                    catLabel = "Rebuildable Dev Artifacts";
                    reason = "Project dependencies or build cache — can be recreated anytime via npm install / rebuild.";
                    conf = "REBUILDABLE";
                }

                if (catLabel != null)
                {
                    raw.Add(new SafeCleanupCandidate
                    {
                        Dir = d,
                        Size = d.TotalBytes,
                        CategoryLabel = catLabel,
                        Reason = reason,
                        Confidence = conf
                    });
                }
            }

            for (int i = 0; i < topFiles.Count; i++)
            {
                var f = topFiles[i];
                if (f.Size < minDirBytes || string.IsNullOrEmpty(f.FullPath)) continue;
                string lowPath = f.FullPath.ToLowerInvariant();
                if (lowPath.Contains(@"\windows\system32") || lowPath.Contains(@"\windows\winsxs")) continue;

                string ext = f.Extension ?? "";
                if (ext == ".dmp" || ext == ".tmp" || ext == ".log" || ext == ".bak" || ext == ".old")
                {
                    raw.Add(new SafeCleanupCandidate
                    {
                        File = f,
                        Size = f.Size,
                        CategoryLabel = ext == ".dmp" ? "Crash Dump File" : ext == ".log" ? "Log File" : "Temp / Backup File",
                        Reason = "Safe to remove diagnostic log, dump, or temporary file.",
                        Confidence = "SAFE"
                    });
                }
            }

            raw.Sort(delegate(SafeCleanupCandidate a, SafeCleanupCandidate b) { return b.Size.CompareTo(a.Size); });

            // Deduplicate nested paths (if parent folder is already in list, skip children inside it)
            var result = new List<SafeCleanupCandidate>(80);
            var selectedPaths = new List<string>(80);
            for (int i = 0; i < raw.Count && result.Count < 80; i++)
            {
                string p = (raw[i].Dir != null ? raw[i].Dir.FullPath : raw[i].File.FullPath).ToLowerInvariant();
                bool nested = false;
                for (int j = 0; j < selectedPaths.Count; j++)
                {
                    string sp = selectedPaths[j];
                    if (p == sp || p.StartsWith(sp.EndsWith("\\") ? sp : sp + "\\"))
                    {
                        nested = true;
                        break;
                    }
                }
                if (!nested)
                {
                    result.Add(raw[i]);
                    selectedPaths.Add(p);
                }
            }
            return result;
        }

        private static void InsertTopFile(List<FileEntry> list, FileEntry item, int maxCount)
        {
            if (list.Count < maxCount)
            {
                list.Add(item);
                if (list.Count == maxCount) list.Sort(delegate(FileEntry a, FileEntry b) { return b.Size.CompareTo(a.Size); });
                return;
            }
            if (item.Size > list[list.Count - 1].Size)
            {
                list[list.Count - 1] = item;
                list.Sort(delegate(FileEntry a, FileEntry b) { return b.Size.CompareTo(a.Size); });
            }
        }

        private static void InsertTopDir(List<DirNode> list, DirNode item, int maxCount)
        {
            if (list.Count < maxCount)
            {
                list.Add(item);
                if (list.Count == maxCount) list.Sort(delegate(DirNode a, DirNode b) { return b.TotalBytes.CompareTo(a.TotalBytes); });
                return;
            }
            if (item.TotalBytes > list[list.Count - 1].TotalBytes)
            {
                list[list.Count - 1] = item;
                list.Sort(delegate(DirNode a, DirNode b) { return b.TotalBytes.CompareTo(a.TotalBytes); });
            }
        }

        private static bool FastPosixDeleteFile(string extPath)
        {
            if (NativeMethods.DeleteFileW(extPath)) return true;
            NativeMethods.SetFileAttributesW(extPath, NativeMethods.FILE_ATTRIBUTE_NORMAL);
            return NativeMethods.DeleteFileW(extPath);
        }

        private static bool FastDeleteAllTargetsParallel(List<string> targets, List<string> deletedOut, List<string> failedOut)
        {
            var queue = new ConcurrentQueue<string>();
            var perTargetDirs = new ConcurrentBag<string>[targets.Count];
            var perTargetPending = new int[targets.Count];
            var perTargetDone = new int[targets.Count];
            for (int i = 0; i < targets.Count; i++)
            {
                perTargetDirs[i] = new ConcurrentBag<string>();
            }

            int pendingWork = 0;
            int deletedFiles = 0;
            long bytesFreed = 0;
            int completedTargets = 0;
            int done = 0;
            var workSignal = new AutoResetEvent(false);
            object outLock = new object();
            long lastEmitTicks = Environment.TickCount;

            for (int i = 0; i < targets.Count; i++)
            {
                string t = targets[i];
                if (Directory.Exists(t))
                {
                    perTargetPending[i] = 1;
                    Interlocked.Increment(ref pendingWork);
                    queue.Enqueue(i + "|" + t);
                }
                else if (File.Exists(t))
                {
                    long fSize = 0;
                    try { fSize = new FileInfo(t).Length; } catch { }
                    if (FastPosixDeleteFile(ToExtendedPath(t)))
                    {
                        Interlocked.Increment(ref deletedFiles);
                        Interlocked.Add(ref bytesFreed, fSize);
                        Interlocked.Increment(ref completedTargets);
                        deletedOut.Add(t);
                        Console.Error.WriteLine("DEL_DONE|" + t);
                    }
                    else
                    {
                        Interlocked.Increment(ref completedTargets);
                        failedOut.Add(t);
                    }
                }
                else
                {
                    Interlocked.Increment(ref completedTargets);
                    failedOut.Add(t);
                }
            }

            if (pendingWork > 0)
            {
                // 8 threads is the NTFS metadata/journal sweet spot on Windows SSDs
                int workerCount = Math.Min(8, Math.Max(4, Environment.ProcessorCount));
                var threads = new Thread[workerCount];
                for (int w = 0; w < workerCount; w++)
                {
                    threads[w] = new Thread(delegate()
                    {
                        string item;
                        while (Volatile.Read(ref done) == 0)
                        {
                            if (!queue.TryDequeue(out item))
                            {
                                if (Volatile.Read(ref pendingWork) <= 0)
                                {
                                    Volatile.Write(ref done, 1);
                                    workSignal.Set();
                                    break;
                                }
                                workSignal.WaitOne(2);
                                continue;
                            }

                            int sep = item.IndexOf('|');
                            int tIdx = int.Parse(item.Substring(0, sep));
                            string cur = item.Substring(sep + 1);
                            perTargetDirs[tIdx].Add(cur);

                            string prefix = cur.EndsWith("\\") ? cur : cur + "\\";
                            NativeMethods.WIN32_FIND_DATAW data;
                            IntPtr h = NativeMethods.FindFirstFileExW(
                                ToExtendedPath(prefix + "*"),
                                NativeMethods.FINDEX_INFO_LEVELS.FindExInfoBasic,
                                out data,
                                NativeMethods.FINDEX_SEARCH_OPS.FindExSearchNameMatch,
                                IntPtr.Zero,
                                NativeMethods.FIND_FIRST_EX_LARGE_FETCH);

                            if (h != NativeMethods.INVALID_HANDLE_VALUE)
                            {
                                try
                                {
                                    do
                                    {
                                        string name = data.cFileName;
                                        if (name == "." || name == "..") continue;
                                        string full = prefix + name;
                                        uint attrs = data.dwFileAttributes;

                                        if ((attrs & NativeMethods.FILE_ATTRIBUTE_REPARSE_POINT) != 0)
                                        {
                                            string extR = ToExtendedPath(full);
                                            if ((attrs & NativeMethods.FILE_ATTRIBUTE_DIRECTORY) != 0)
                                                NativeMethods.RemoveDirectoryW(extR);
                                            else if (FastPosixDeleteFile(extR))
                                                Interlocked.Increment(ref deletedFiles);
                                            continue;
                                        }

                                        if ((attrs & NativeMethods.FILE_ATTRIBUTE_DIRECTORY) != 0)
                                        {
                                            Interlocked.Increment(ref perTargetPending[tIdx]);
                                            Interlocked.Increment(ref pendingWork);
                                            queue.Enqueue(tIdx + "|" + full);
                                            workSignal.Set();
                                        }
                                        else
                                        {
                                            long fSize = ((long)data.nFileSizeHigh << 32) | data.nFileSizeLow;
                                            if (FastPosixDeleteFile(ToExtendedPath(full)))
                                            {
                                                Interlocked.Increment(ref deletedFiles);
                                                Interlocked.Add(ref bytesFreed, fSize);
                                            }
                                        }
                                    }
                                    while (NativeMethods.FindNextFileW(h, out data));
                                }
                                finally { NativeMethods.FindClose(h); }
                            }

                            // If this target's entire subtree has been traversed & files deleted, remove its empty dirs immediately
                            if (Interlocked.Decrement(ref perTargetPending[tIdx]) == 0)
                            {
                                if (Interlocked.CompareExchange(ref perTargetDone[tIdx], 1, 0) == 0)
                                {
                                    var dirList = new List<string>(perTargetDirs[tIdx]);
                                    dirList.Sort(delegate(string a, string b) { return b.Length.CompareTo(a.Length); });
                                    int removed = 0;
                                    for (int d = 0; d < dirList.Count; d++)
                                    {
                                        string extD = ToExtendedPath(dirList[d]);
                                        if (!NativeMethods.RemoveDirectoryW(extD))
                                        {
                                            NativeMethods.SetFileAttributesW(extD, NativeMethods.FILE_ATTRIBUTE_NORMAL);
                                            if (NativeMethods.RemoveDirectoryW(extD)) removed++;
                                        }
                                        else
                                        {
                                            removed++;
                                        }
                                    }
                                    int doneT = Interlocked.Increment(ref completedTargets);
                                    lock (outLock)
                                    {
                                        if (removed > 0 || !Directory.Exists(targets[tIdx]))
                                        {
                                            deletedOut.Add(targets[tIdx]);
                                            Console.Error.WriteLine("DEL_DONE|" + targets[tIdx]);
                                        }
                                        else
                                        {
                                            failedOut.Add(targets[tIdx]);
                                        }
                                        Console.Error.WriteLine(string.Format("DEL_PROGRESS|{0}|{1}|{2}|{3}|{4}", doneT, targets.Count, Volatile.Read(ref deletedFiles), Interlocked.Read(ref bytesFreed), targets[tIdx]));
                                    }
                                }
                            }

                            long now = Environment.TickCount;
                            long prev = Interlocked.Read(ref lastEmitTicks);
                            if (now - prev >= 120 && Interlocked.CompareExchange(ref lastEmitTicks, now, prev) == prev)
                            {
                                Console.Error.WriteLine(string.Format("DEL_PROGRESS|{0}|{1}|{2}|{3}|{4}", Math.Min(targets.Count, Volatile.Read(ref completedTargets) + 1), targets.Count, Volatile.Read(ref deletedFiles), Interlocked.Read(ref bytesFreed), cur));
                            }

                            if (Interlocked.Decrement(ref pendingWork) <= 0)
                            {
                                Volatile.Write(ref done, 1);
                                workSignal.Set();
                            }
                        }
                    });
                    threads[w].Start();
                }
                for (int w = 0; w < workerCount; w++) threads[w].Join();
            }
            return true;
        }

        private static bool MoveBatchToRecycleBin(List<string> paths)
        {
            if (paths.Count == 0) return true;
            var sb = new StringBuilder();
            for (int i = 0; i < paths.Count; i++)
            {
                sb.Append(paths[i]).Append('\0');
            }
            sb.Append('\0');
            var op = new NativeMethods.SHFILEOPSTRUCTW
            {
                hwnd = IntPtr.Zero,
                wFunc = NativeMethods.FO_DELETE,
                pFrom = sb.ToString(),
                pTo = null,
                fFlags = (ushort)(NativeMethods.FOF_ALLOWUNDO | NativeMethods.FOF_NOCONFIRMATION | NativeMethods.FOF_NOERRORUI | NativeMethods.FOF_SILENT | 0x0200),
                fAnyOperationsAborted = false,
                hNameMappings = IntPtr.Zero,
                lpszProgressTitle = null
            };
            int res = NativeMethods.SHFileOperationW(ref op);
            return res == 0 && !op.fAnyOperationsAborted;
        }

        private static void MoveAllTargetsToRecycleParallel(List<string> targets, List<string> deletedOut, List<string> failedOut)
        {
            // Move whole target folders/files in parallel across 8 STA threads (atomic O(1) directory move per folder on same volume)
            int nextIdx = -1;
            int doneTargets = 0;
            object outLock = new object();
            int workerCount = Math.Min(8, Math.Max(1, targets.Count));
            var threads = new Thread[workerCount];

            for (int w = 0; w < workerCount; w++)
            {
                threads[w] = new Thread(delegate()
                {
                    while (true)
                    {
                        int i = Interlocked.Increment(ref nextIdx);
                        if (i >= targets.Count) break;
                        string target = targets[i];
                        Console.Error.WriteLine(string.Format("DEL_PROGRESS|{0}|{1}|0|{2}", i + 1, targets.Count, target));

                        bool ok = false;
                        try
                        {
                            ok = MoveBatchToRecycleBin(new List<string> { target });
                        }
                        catch { ok = false; }

                        int finished = Interlocked.Increment(ref doneTargets);
                        lock (outLock)
                        {
                            if (ok)
                            {
                                deletedOut.Add(target);
                                Console.Error.WriteLine("DEL_DONE|" + target);
                            }
                            else
                            {
                                failedOut.Add(target);
                            }
                            Console.Error.WriteLine(string.Format("DEL_PROGRESS|{0}|{1}|0|{2}", finished, targets.Count, target));
                        }
                    }
                });
                threads[w].SetApartmentState(ApartmentState.STA);
                threads[w].Start();
            }
            for (int w = 0; w < workerCount; w++) threads[w].Join();
        }

        private static int RunFastDelete(string mode, string listFilePath)
        {
            if (!File.Exists(listFilePath)) return 1;
            bool useRecycle = string.Equals(mode, "recycle", StringComparison.OrdinalIgnoreCase);
            var lines = File.ReadAllLines(listFilePath, Encoding.UTF8);
            var targets = new List<string>();
            for (int i = 0; i < lines.Length; i++)
            {
                string p = lines[i].Trim();
                if (p.Length > 0) targets.Add(p);
            }

            var deleted = new List<string>();
            var failed = new List<string>();

            if (useRecycle)
            {
                MoveAllTargetsToRecycleParallel(targets, deleted, failed);
            }
            else
            {
                FastDeleteAllTargetsParallel(targets, deleted, failed);
            }

            var sb = new StringBuilder();
            sb.Append("{\"deleted\":[");
            for (int i = 0; i < deleted.Count; i++)
            {
                if (i > 0) sb.Append(',');
                sb.Append('"').Append(deleted[i].Replace("\\", "\\\\").Replace("\"", "\\\"")).Append('"');
            }
            sb.Append("],\"failed\":[");
            for (int i = 0; i < failed.Count; i++)
            {
                if (i > 0) sb.Append(',');
                sb.Append('"').Append(failed[i].Replace("\\", "\\\\").Replace("\"", "\\\"")).Append('"');
            }
            sb.Append("]}");
            Console.WriteLine(sb.ToString());
            return 0;
        }

        private static int RunLockCheck(string targetPath, string[] sampleFiles)
        {
            uint handle;
            string key = Guid.NewGuid().ToString();
            var results = new List<string>();
            var seenPids = new HashSet<int>();

            if (sampleFiles.Length > 0 && NativeMethods.RmStartSession(out handle, 0, key) == 0)
            {
                try
                {
                    if (NativeMethods.RmRegisterResources(handle, (uint)sampleFiles.Length, sampleFiles, 0, IntPtr.Zero, 0, null) == 0)
                    {
                        uint needed = 0, count = 0, reasons = 0;
                        int res = NativeMethods.RmGetList(handle, out needed, ref count, null, ref reasons);
                        if (res == 234 && needed > 0)
                        {
                            var infos = new NativeMethods.RM_PROCESS_INFO[needed];
                            count = needed;
                            if (NativeMethods.RmGetList(handle, out needed, ref count, infos, ref reasons) == 0)
                            {
                                for (int i = 0; i < count; i++)
                                {
                                    int pid = infos[i].Process.dwProcessId;
                                    if (seenPids.Add(pid))
                                        results.Add(pid + "|" + infos[i].strAppName + "|Holding active file handle (Restart Manager)");
                                }
                            }
                        }
                    }
                }
                finally { NativeMethods.RmEndSession(handle); }
            }

            string normTarget = Path.GetFullPath(targetPath).ToLowerInvariant();
            try
            {
                var procs = Process.GetProcesses();
                for (int i = 0; i < procs.Length; i++)
                {
                    try
                    {
                        var p = procs[i];
                        if (seenPids.Contains(p.Id)) continue;
                        string exe = p.MainModule != null ? p.MainModule.FileName : null;
                        if (exe != null)
                        {
                            string exeLow = exe.ToLowerInvariant();
                            if (exeLow == normTarget || exeLow.StartsWith(normTarget + "\\"))
                            {
                                seenPids.Add(p.Id);
                                results.Add(p.Id + "|" + p.ProcessName + "|Running executable inside target");
                            }
                        }
                    }
                    catch { }
                }
            }
            catch { }

            for (int i = 0; i < results.Count; i++) Console.WriteLine(results[i]);
            return 0;
        }

        private static bool TryNtfsMftScan(string driveRoot, string outputPath)
        {
            // Only for drive roots like C:\
            if (driveRoot.Length < 2 || driveRoot.Length > 3 || driveRoot[1] != ':') return false;
            string driveLetter = driveRoot.Substring(0, 2); // "C:"
            string rootNorm = driveLetter + "\\";

            try
            {
                var di = new DriveInfo(driveLetter);
                if (!string.Equals(di.DriveFormat, "NTFS", StringComparison.OrdinalIgnoreCase)) return false;
            }
            catch { return false; }

            var totalWatch = Stopwatch.StartNew();
            var enumWatch = Stopwatch.StartNew();

            IntPtr volHandle = NativeMethods.CreateFileW(
                @"\\.\" + driveLetter,
                NativeMethods.GENERIC_READ,
                NativeMethods.FILE_SHARE_READ | NativeMethods.FILE_SHARE_WRITE | NativeMethods.FILE_SHARE_DELETE,
                IntPtr.Zero, NativeMethods.OPEN_EXISTING, NativeMethods.FILE_FLAG_SEQUENTIAL_SCAN, IntPtr.Zero);

            if (volHandle == NativeMethods.INVALID_HANDLE_VALUE) return false;

            IntPtr mftHandle = NativeMethods.INVALID_HANDLE_VALUE;
            try
            {
                int volDataSize = Marshal.SizeOf(typeof(NativeMethods.NTFS_VOLUME_DATA_BUFFER));
                IntPtr volDataPtr = Marshal.AllocHGlobal(volDataSize);
                NativeMethods.NTFS_VOLUME_DATA_BUFFER volData;
                try
                {
                    uint bytesRet;
                    if (!NativeMethods.DeviceIoControl(volHandle, NativeMethods.FSCTL_GET_NTFS_VOLUME_DATA, IntPtr.Zero, 0, volDataPtr, (uint)volDataSize, out bytesRet, IntPtr.Zero))
                        return false;
                    volData = (NativeMethods.NTFS_VOLUME_DATA_BUFFER)Marshal.PtrToStructure(volDataPtr, typeof(NativeMethods.NTFS_VOLUME_DATA_BUFFER));
                }
                finally { Marshal.FreeHGlobal(volDataPtr); }

                int recordSize = (int)volData.BytesPerFileRecordSegment;
                long clusterSize = volData.BytesPerCluster;
                if (recordSize <= 0 || clusterSize <= 0) return false;

                long totalRecords = volData.MftValidDataLength / recordSize;
                if (totalRecords <= 0 || totalRecords > 50000000) return false;

                // Get $MFT extents via FSCTL_GET_RETRIEVAL_POINTERS
                mftHandle = NativeMethods.CreateFileW(
                    @"\\?\" + driveLetter + @"\$MFT",
                    NativeMethods.FILE_READ_ATTRIBUTES,
                    NativeMethods.FILE_SHARE_READ | NativeMethods.FILE_SHARE_WRITE | NativeMethods.FILE_SHARE_DELETE,
                    IntPtr.Zero, NativeMethods.OPEN_EXISTING, 0, IntPtr.Zero);

                var extents = new List<MftExtent>();
                if (mftHandle != NativeMethods.INVALID_HANDLE_VALUE)
                {
                    long startingVcn = 0;
                    int outBufSize = 65536;
                    IntPtr inBuf = Marshal.AllocHGlobal(8);
                    IntPtr outBuf = Marshal.AllocHGlobal(outBufSize);
                    try
                    {
                        while (true)
                        {
                            Marshal.WriteInt64(inBuf, startingVcn);
                            uint retBytes;
                            bool ok = NativeMethods.DeviceIoControl(mftHandle, NativeMethods.FSCTL_GET_RETRIEVAL_POINTERS, inBuf, 8, outBuf, (uint)outBufSize, out retBytes, IntPtr.Zero);
                            int err = Marshal.GetLastWin32Error();
                            if (!ok && err != 234) break; // 234 = ERROR_MORE_DATA

                            int extentCount = Marshal.ReadInt32(outBuf, 0);
                            long curVcn = Marshal.ReadInt64(outBuf, 8);
                            int offset = 16;
                            for (int i = 0; i < extentCount; i++)
                            {
                                long nextVcn = Marshal.ReadInt64(outBuf, offset);
                                long lcn = Marshal.ReadInt64(outBuf, offset + 8);
                                offset += 16;
                                if (lcn >= 0)
                                {
                                    extents.Add(new MftExtent { VcnStart = curVcn, VcnCount = nextVcn - curVcn, LcnStart = lcn });
                                }
                                curVcn = nextVcn;
                            }
                            startingVcn = curVcn;
                            if (ok) break;
                        }
                    }
                    finally
                    {
                        Marshal.FreeHGlobal(inBuf);
                        Marshal.FreeHGlobal(outBuf);
                    }
                }

                if (extents.Count == 0)
                {
                    long mftClusters = (volData.MftValidDataLength + clusterSize - 1) / clusterSize;
                    extents.Add(new MftExtent { VcnStart = 0, VcnCount = mftClusters, LcnStart = volData.MftStartLcn });
                }

                var nodes = new MftNodeInfo[totalRecords];
                var extDataList = new List<KeyValuePair<long, long>>(4096);
                int chunkSize = 4 * 1024 * 1024;
                // Ensure chunkSize is multiple of recordSize and clusterSize
                chunkSize = (chunkSize / (int)Math.Max(recordSize, clusterSize)) * (int)Math.Max(recordSize, clusterSize);
                if (chunkSize < recordSize) chunkSize = recordSize * 1024;
                byte[] buf = new byte[chunkSize];

                long processedRecords = 0;
                long runningFiles = 0;
                long runningFolders = 0;
                long runningBytes = 0;
                long lastReportTicks = Environment.TickCount;

                for (int eIdx = 0; eIdx < extents.Count; eIdx++)
                {
                    var ext = extents[eIdx];
                    long extByteStart = ext.LcnStart * clusterSize;
                    long extByteLen = ext.VcnCount * clusterSize;
                    long newPos;
                    if (!NativeMethods.SetFilePointerEx(volHandle, extByteStart, out newPos, 0)) continue;

                    long extRead = 0;
                    while (extRead < extByteLen && processedRecords < totalRecords)
                    {
                        uint toRead = (uint)Math.Min(chunkSize, extByteLen - extRead);
                        uint bytesRead;
                        if (!NativeMethods.ReadFile(volHandle, buf, toRead, out bytesRead, IntPtr.Zero) || bytesRead == 0) break;
                        extRead += bytesRead;

                        int recsInBuf = (int)(bytesRead / recordSize);
                        for (int r = 0; r < recsInBuf && processedRecords < totalRecords; r++)
                        {
                            long recIdx = processedRecords++;
                            int baseOff = r * recordSize;
                            // Magic "FILE" = 0x454C4946
                            if (BitConverter.ToInt32(buf, baseOff) != 0x454C4946) continue;
                            ushort flags = BitConverter.ToUInt16(buf, baseOff + 22);
                            if ((flags & 0x01) == 0) continue; // not in use

                            // USA fixup
                            ushort usaOffset = BitConverter.ToUInt16(buf, baseOff + 4);
                            ushort usaCount = BitConverter.ToUInt16(buf, baseOff + 6);
                            if (usaOffset > 0 && usaCount > 1 && usaOffset + usaCount * 2 <= recordSize)
                            {
                                ushort usn = BitConverter.ToUInt16(buf, baseOff + usaOffset);
                                for (int s = 1; s < usaCount; s++)
                                {
                                    int sectorEnd = baseOff + s * 512 - 2;
                                    if (sectorEnd + 2 <= baseOff + recordSize && BitConverter.ToUInt16(buf, sectorEnd) == usn)
                                    {
                                        buf[sectorEnd] = buf[baseOff + usaOffset + s * 2];
                                        buf[sectorEnd + 1] = buf[baseOff + usaOffset + s * 2 + 1];
                                    }
                                }
                            }

                            long baseFileRec = BitConverter.ToInt64(buf, baseOff + 32) & 0x0000FFFFFFFFFFFFL;
                            bool isDir = (flags & 0x02) != 0;
                            ushort firstAttr = BitConverter.ToUInt16(buf, baseOff + 20);
                            int attrOff = baseOff + firstAttr;
                            int recEnd = baseOff + recordSize;

                            long parentRec = -1;
                            string bestName = null;
                            byte bestNs = 255;
                            long modMs = 0;
                            long dataSize = 0;
                            bool isReparse = false;
                            bool gotData = false;

                            while (attrOff + 16 <= recEnd)
                            {
                                uint attrType = BitConverter.ToUInt32(buf, attrOff);
                                if (attrType == 0xFFFFFFFF) break;
                                int attrLen = BitConverter.ToInt32(buf, attrOff + 4);
                                if (attrLen <= 0 || attrOff + attrLen > recEnd) break;

                                byte nonRes = buf[attrOff + 8];
                                byte attrNameLen = buf[attrOff + 9];

                                if (attrType == 0x30 && nonRes == 0 && baseFileRec == 0) // $FILE_NAME
                                {
                                    ushort valLen = BitConverter.ToUInt16(buf, attrOff + 16);
                                    ushort valOff = BitConverter.ToUInt16(buf, attrOff + 20);
                                    int fnOff = attrOff + valOff;
                                    if (fnOff + 66 <= attrOff + attrLen && valLen >= 66)
                                    {
                                        long pRef = BitConverter.ToInt64(buf, fnOff) & 0x0000FFFFFFFFFFFFL;
                                        long mTime = BitConverter.ToInt64(buf, fnOff + 16);
                                        uint fnFlags = BitConverter.ToUInt32(buf, fnOff + 56);
                                        byte nameLenChars = buf[fnOff + 64];
                                        byte ns = buf[fnOff + 65];
                                        if (fnOff + 66 + nameLenChars * 2 <= attrOff + attrLen)
                                        {
                                            // Prefer Win32 (1) or Win32+DOS (3) over DOS-only (2)
                                            if (bestName == null || (ns != 2 && bestNs == 2) || ns == 1 || ns == 3)
                                            {
                                                bestName = Encoding.Unicode.GetString(buf, fnOff + 66, nameLenChars * 2);
                                                bestNs = ns;
                                                parentRec = pRef;
                                                modMs = WinTimeToUnixMs(mTime);
                                                if ((fnFlags & 0x0400) != 0) isReparse = true;
                                            }
                                        }
                                    }
                                }
                                else if (attrType == 0x80 && attrNameLen == 0 && !gotData) // Unnamed $DATA
                                {
                                    if (nonRes == 0)
                                    {
                                        gotData = true;
                                        dataSize = BitConverter.ToUInt32(buf, attrOff + 16);
                                    }
                                    else if (attrOff + 56 <= attrOff + attrLen)
                                    {
                                        long lowestVcn = BitConverter.ToInt64(buf, attrOff + 16);
                                        if (lowestVcn == 0)
                                        {
                                            gotData = true;
                                            ushort attrFlags = BitConverter.ToUInt16(buf, attrOff + 12);
                                            long allocSize = BitConverter.ToInt64(buf, attrOff + 40);
                                            long realSize = BitConverter.ToInt64(buf, attrOff + 48);
                                            if ((attrFlags & 0x8001) != 0) // compressed or sparse
                                            {
                                                dataSize = allocSize;
                                            }
                                            else
                                            {
                                                dataSize = allocSize > 0 ? allocSize : realSize;
                                            }
                                        }
                                    }
                                }

                                attrOff += attrLen;
                            }

                            // Extension MFT record: attach its $DATA size to its base MFT record
                            if (baseFileRec != 0)
                            {
                                if (gotData && dataSize > 0 && baseFileRec < totalRecords)
                                {
                                    extDataList.Add(new KeyValuePair<long, long>(baseFileRec, dataSize));
                                    runningBytes += dataSize;
                                }
                                continue;
                            }

                            if (bestName != null && !isReparse && recIdx >= 0)
                            {
                                if (recIdx == 5)
                                {
                                    nodes[recIdx] = new MftNodeInfo { ParentRecord = 5, Name = rootNorm, IsDir = true, InUse = true };
                                    runningFolders++;
                                    continue;
                                }

                                long sz = isDir ? 0 : Math.Max(0, dataSize);
                                nodes[recIdx] = new MftNodeInfo
                                {
                                    ParentRecord = parentRec,
                                    Name = bestName,
                                    Size = sz,
                                    ModifiedMs = modMs,
                                    IsDir = isDir,
                                    InUse = true,
                                    IsReparse = isReparse
                                };
                                if (isDir) runningFolders++;
                                else { runningFiles++; runningBytes += sz; }
                            }
                        }

                        long nowTicks = Environment.TickCount;
                        if (nowTicks - lastReportTicks >= 150)
                        {
                            lastReportTicks = nowTicks;
                            Console.Error.WriteLine(string.Format(
                                "PROGRESS|{0}|{1}|{2}|Reading NTFS MFT ({3:N0} / {4:N0} records)...",
                                runningFiles, runningFolders, runningBytes, processedRecords, totalRecords));
                        }
                    }
                }

                // Merge extension MFT record $DATA sizes into their base records
                for (int i = 0; i < extDataList.Count; i++)
                {
                    long bRec = extDataList[i].Key;
                    if (bRec >= 0 && bRec < totalRecords && nodes[bRec].InUse && !nodes[bRec].IsDir)
                    {
                        if (nodes[bRec].Size == 0)
                        {
                            nodes[bRec].Size = extDataList[i].Value;
                        }
                    }
                }
                enumWatch.Stop();

                // Build DirNode tree from MFT records
                var aggWatch = Stopwatch.StartNew();
                var dirMap = new Dictionary<long, DirNode>(65536);
                var rootDir = new DirNode { Name = rootNorm, FullPath = rootNorm, Depth = 0 };
                dirMap[5] = rootDir;

                for (long i = 0; i < totalRecords; i++)
                {
                    if (!nodes[i].InUse || !nodes[i].IsDir || i == 5) continue;
                    dirMap[i] = new DirNode
                    {
                        Name = nodes[i].Name,
                        ModifiedMs = nodes[i].ModifiedMs,
                        Depth = -1
                    };
                }

                // Link directory hierarchy
                foreach (var kv in dirMap)
                {
                    if (kv.Key == 5) continue;
                    long pRec = nodes[kv.Key].ParentRecord;
                    DirNode parentDir;
                    if (dirMap.TryGetValue(pRec, out parentDir))
                    {
                        parentDir.SubDirs.Add(kv.Value);
                    }
                }

                // Assign depths & FullPaths via BFS from root (record 5)
                var bfs = new Queue<DirNode>();
                bfs.Enqueue(rootDir);
                long totalFolders = 0;
                while (bfs.Count > 0)
                {
                    var cur = bfs.Dequeue();
                    totalFolders++;
                    string prefix = cur.FullPath.EndsWith("\\") ? cur.FullPath : cur.FullPath + "\\";
                    for (int i = 0; i < cur.SubDirs.Count; i++)
                    {
                        var sub = cur.SubDirs[i];
                        sub.Depth = cur.Depth + 1;
                        sub.FullPath = prefix + sub.Name;
                        bfs.Enqueue(sub);
                    }
                }

                long[] catBytes = new long[9];
                long[] catCounts = new long[9];
                long totalFiles = 0;
                long totalBytes = 0;
                var globalTopFiles = new List<FileEntry>(64);
                long globalMinTop = 0;

                for (long i = 0; i < totalRecords; i++)
                {
                    if (!nodes[i].InUse || nodes[i].IsDir) continue;
                    long pRec = nodes[i].ParentRecord;
                    DirNode parentDir;
                    if (!dirMap.TryGetValue(pRec, out parentDir) || parentDir.Depth < 0) continue;

                    long sz = nodes[i].Size;
                    string extLower;
                    int catId = FastGetCategory(nodes[i].Name, out extLower);
                    catBytes[catId] += sz;
                    catCounts[catId] += 1;
                    totalFiles++;
                    totalBytes += sz;

                    parentDir.DirectFileBytes += sz;
                    parentDir.DirectFileCount += 1;

                    bool needDir = parentDir.Depth < 5 && (parentDir.TopFiles.Count < 40 || (parentDir.TopFiles.Count > 0 && sz > parentDir.TopFiles[parentDir.TopFiles.Count - 1].Size));
                    bool needGlobal = sz > 0 && (globalTopFiles.Count < 60 || sz > globalMinTop);
                    if (needDir || needGlobal)
                    {
                        string prefix = parentDir.FullPath.EndsWith("\\") ? parentDir.FullPath : parentDir.FullPath + "\\";
                        var fe = new FileEntry
                        {
                            Name = nodes[i].Name,
                            FullPath = prefix + nodes[i].Name,
                            Size = sz,
                            Extension = extLower,
                            CategoryId = catId,
                            ModifiedMs = nodes[i].ModifiedMs
                        };
                        if (needDir) InsertTopFile(parentDir.TopFiles, fe, 40);
                        if (needGlobal)
                        {
                            InsertTopFile(globalTopFiles, fe, 60);
                            if (globalTopFiles.Count >= 60) globalMinTop = globalTopFiles[globalTopFiles.Count - 1].Size;
                        }
                    }
                }

                // Bottom-up aggregation
                var allReachable = new List<DirNode>(dirMap.Count);
                foreach (var kv in dirMap)
                {
                    if (kv.Value.Depth >= 0) allReachable.Add(kv.Value);
                }
                allReachable.Sort(delegate(DirNode a, DirNode b) { return b.Depth.CompareTo(a.Depth); });

                var topFolders = new List<DirNode>(48);
                for (int i = 0; i < allReachable.Count; i++)
                {
                    var d = allReachable[i];
                    long tb = d.DirectFileBytes;
                    int tf = d.DirectFileCount;
                    int td = 0;
                    for (int j = 0; j < d.SubDirs.Count; j++)
                    {
                        var sub = d.SubDirs[j];
                        tb += sub.TotalBytes;
                        tf += sub.TotalFiles;
                        td += 1 + sub.TotalFolders;
                    }
                    d.TotalBytes = tb;
                    d.TotalFiles = tf;
                    d.TotalFolders = td;
                    if (d.Depth > 0 && tb > 0) InsertTopDir(topFolders, d, 40);
                }

                globalTopFiles.Sort(delegate(FileEntry a, FileEntry b) { return b.Size.CompareTo(a.Size); });
                topFolders.Sort(delegate(DirNode a, DirNode b) { return b.TotalBytes.CompareTo(a.TotalBytes); });
                var safeCleanup = CollectSafeCleanup(allReachable, globalTopFiles);
                aggWatch.Stop();

                long totalMs = Math.Max(1, totalWatch.ElapsedMilliseconds);
                long fps = (totalFiles * 1000L) / totalMs;
                WriteOutputJson(outputPath, rootDir, totalFiles, totalFolders, 0, totalMs, enumWatch.ElapsedMilliseconds, aggWatch.ElapsedMilliseconds, fps, "ntfs_mft", false, null, catBytes, catCounts, totalBytes, globalTopFiles, topFolders, safeCleanup);
                return true;
            }
            catch
            {
                return false;
            }
            finally
            {
                if (mftHandle != NativeMethods.INVALID_HANDLE_VALUE) NativeMethods.CloseHandle(mftHandle);
                NativeMethods.CloseHandle(volHandle);
            }
        }

        private static void WriteOutputJson(
            string outputPath, DirNode root, long scannedFiles, long scannedFolders, long skippedCount,
            long totalDurationMs, long enumMs, long aggMs, long filesPerSec, string mode,
            bool isPaused, string pauseStatePath,
            long[] catBytes, long[] catCounts, long scannedBytes,
            List<FileEntry> globalTopFiles, List<DirNode> topFolders, List<SafeCleanupCandidate> safeCleanup)
        {
            long scannedAtUnix = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
            using (var sw = new StreamWriter(outputPath, false, new UTF8Encoding(false), 65536))
            {
                sw.Write("{\"root\":");
                WriteDirJson(sw, root, 0, 6);
                sw.Write(",\"totalBytes\":"); sw.Write(root.TotalBytes);
                sw.Write(",\"totalFiles\":"); sw.Write(scannedFiles);
                sw.Write(",\"totalFolders\":"); sw.Write(scannedFolders);
                sw.Write(",\"skippedCount\":"); sw.Write(skippedCount);
                sw.Write(",\"durationMs\":"); sw.Write(totalDurationMs);
                sw.Write(",\"scannedAt\":"); sw.Write(scannedAtUnix);
                sw.Write(",\"status\":\""); sw.Write(isPaused ? "paused" : "completed"); sw.Write("\"");
                if (pauseStatePath != null)
                {
                    sw.Write(",\"pauseStatePath\":"); WriteJsonStr(sw, pauseStatePath);
                }

                sw.Write(",\"timing\":{\"enumMs\":"); sw.Write(enumMs);
                sw.Write(",\"aggregateMs\":"); sw.Write(aggMs);
                sw.Write(",\"serializeMs\":0,\"totalMs\":"); sw.Write(totalDurationMs);
                sw.Write(",\"filesPerSec\":"); sw.Write(filesPerSec);
                sw.Write(",\"mode\":\""); sw.Write(mode); sw.Write("\"}");

                sw.Write(",\"categories\":[");
                var catEntries = new List<int>();
                for (int i = 0; i < 9; i++) if (catCounts[i] > 0 || catBytes[i] > 0) catEntries.Add(i);
                catEntries.Sort(delegate(int a, int b) { return catBytes[b].CompareTo(catBytes[a]); });
                for (int idx = 0; idx < catEntries.Count; idx++)
                {
                    int c = catEntries[idx];
                    double pct = scannedBytes > 0 ? Math.Round(((double)catBytes[c] / scannedBytes) * 1000.0) / 10.0 : 0.0;
                    if (idx > 0) sw.Write(",");
                    sw.Write("{\"category\":\""); sw.Write(CategoryNames[c]);
                    sw.Write("\",\"size\":"); sw.Write(catBytes[c]);
                    sw.Write(",\"count\":"); sw.Write(catCounts[c]);
                    sw.Write(",\"percentage\":"); sw.Write(pct.ToString(System.Globalization.CultureInfo.InvariantCulture));
                    sw.Write("}");
                }
                sw.Write("]");

                sw.Write(",\"largestFiles\":[");
                for (int i = 0; i < globalTopFiles.Count; i++) { if (i > 0) sw.Write(","); WriteFileJson(sw, globalTopFiles[i]); }
                sw.Write("]");

                sw.Write(",\"largestFolders\":[");
                for (int i = 0; i < topFolders.Count; i++) { if (i > 0) sw.Write(","); WriteDirSummaryJson(sw, topFolders[i]); }
                sw.Write("],\"safeCleanupItems\":[");
                for (int i = 0; i < safeCleanup.Count; i++)
                {
                    if (i > 0) sw.Write(",");
                    var sc = safeCleanup[i];
                    sw.Write("{\"node\":");
                    if (sc.Dir != null) WriteDirSummaryJson(sw, sc.Dir);
                    else WriteFileJson(sw, sc.File);
                    sw.Write(",\"categoryLabel\":"); WriteJsonStr(sw, sc.CategoryLabel);
                    sw.Write(",\"reason\":"); WriteJsonStr(sw, sc.Reason);
                    sw.Write(",\"confidence\":\""); sw.Write(sc.Confidence); sw.Write("\"}");
                }
                sw.Write("]}");
            }
        }

        static int Main(string[] args)
        {
            if (args.Length >= 1 && args[0] == "--is-admin")
            {
                Console.WriteLine(IsAdministrator() ? "1" : "0");
                return 0;
            }

            if (args.Length >= 3 && args[0] == "--delete")
            {
                return RunFastDelete(args[1], args[2]);
            }

            if (args.Length >= 2 && args[0] == "--locks")
            {
                string target = args[1];
                var files = new string[Math.Max(0, args.Length - 2)];
                for (int i = 2; i < args.Length; i++) files[i - 2] = args[i];
                return RunLockCheck(target, files);
            }

            bool isResume = false;
            string resumeStatePath = null;
            string targetPath;
            string outputPath;

            if (args.Length >= 3 && args[0] == "--resume")
            {
                isResume = true;
                resumeStatePath = args[1];
                outputPath = args[2];
                targetPath = "";
            }
            else if (args.Length >= 2)
            {
                targetPath = Path.GetFullPath(args[0]);
                outputPath = args[1];
            }
            else
            {
                Console.Error.WriteLine("Usage: FastScanner.exe <targetPath> <outputJsonPath>");
                return 1;
            }

            // Try ultra-fast NTFS $MFT scan when running as Admin on a drive root
            if (!isResume && IsAdministrator())
            {
                if (TryNtfsMftScan(targetPath, outputPath))
                {
                    return 0;
                }
            }

            var totalWatch = Stopwatch.StartNew();
            var enumWatch = Stopwatch.StartNew();

            long scannedFiles = 0;
            long scannedFolders = 0;
            long scannedBytes = 0;
            long skippedCount = 0;
            long[] catBytes = new long[9];
            long[] catCounts = new long[9];
            var queue = new ConcurrentQueue<DirNode>();
            var allDirs = new ConcurrentBag<DirNode>();
            DirNode root = null;
            int pendingDirs = 0;

            if (isResume && File.Exists(resumeStatePath))
            {
                // Resume from saved pause state: line 1 = targetPath|files|folders|bytes|skipped|catBytes...|catCounts...
                // Remaining lines = pending dir paths
                var lines = File.ReadAllLines(resumeStatePath, Encoding.UTF8);
                if (lines.Length > 0)
                {
                    var hdr = lines[0].Split('|');
                    targetPath = hdr[0];
                    scannedFiles = long.Parse(hdr[1]);
                    scannedFolders = long.Parse(hdr[2]);
                    scannedBytes = long.Parse(hdr[3]);
                    skippedCount = long.Parse(hdr[4]);
                    for (int i = 0; i < 9; i++) catBytes[i] = long.Parse(hdr[5 + i]);
                    for (int i = 0; i < 9; i++) catCounts[i] = long.Parse(hdr[14 + i]);
                }
                string rName = Path.GetFileName(targetPath.TrimEnd('\\'));
                if (string.IsNullOrEmpty(rName)) rName = targetPath;
                root = new DirNode { Name = rName, FullPath = targetPath, Depth = 0 };
                allDirs.Add(root);

                for (int i = 1; i < lines.Length; i++)
                {
                    string p = lines[i].Trim();
                    if (p.Length == 0) continue;
                    var sub = new DirNode { Name = Path.GetFileName(p) ?? p, FullPath = p, Depth = 1 };
                    root.SubDirs.Add(sub);
                    queue.Enqueue(sub);
                    pendingDirs++;
                }
            }
            else
            {
                string rootName = Path.GetFileName(targetPath.TrimEnd('\\'));
                if (string.IsNullOrEmpty(rootName)) rootName = targetPath;
                root = new DirNode { Name = rootName, FullPath = targetPath, Depth = 0 };
                queue.Enqueue(root);
                pendingDirs = 1;
            }

            string latestPath = targetPath;
            object topLock = new object();
            var globalTopFiles = new List<FileEntry>(64);
            long globalMinTopSize = 0;
            int done = 0;
            int pauseRequested = 0;
            var workSignal = new AutoResetEvent(false);

            // Listen on stdin for PAUSE command
            var stdinThread = new Thread(delegate()
            {
                try
                {
                    string line;
                    while ((line = Console.In.ReadLine()) != null)
                    {
                        if (line.Trim().Equals("PAUSE", StringComparison.OrdinalIgnoreCase))
                        {
                            Volatile.Write(ref pauseRequested, 1);
                            Volatile.Write(ref done, 1);
                            workSignal.Set();
                            break;
                        }
                    }
                }
                catch { }
            });
            stdinThread.IsBackground = true;
            stdinThread.Start();

            int workerCount = Math.Max(8, Environment.ProcessorCount * 2);
            var threads = new Thread[workerCount];

            var progressThread = new Thread(delegate()
            {
                while (Volatile.Read(ref done) == 0)
                {
                    Thread.Sleep(150);
                    Console.Error.WriteLine(string.Format(
                        "PROGRESS|{0}|{1}|{2}|{3}",
                        Interlocked.Read(ref scannedFiles),
                        Interlocked.Read(ref scannedFolders),
                        Interlocked.Read(ref scannedBytes),
                        latestPath
                    ));
                }
            });
            progressThread.IsBackground = true;
            progressThread.Start();

            for (int t = 0; t < workerCount; t++)
            {
                threads[t] = new Thread(delegate()
                {
                    long[] localCatBytes = new long[9];
                    long[] localCatCounts = new long[9];
                    var localTopFiles = new List<FileEntry>(64);
                    long localMinTopSize = 0;

                    DirNode dir;
                    while (Volatile.Read(ref done) == 0 && Volatile.Read(ref pauseRequested) == 0)
                    {
                        if (!queue.TryDequeue(out dir))
                        {
                            if (Volatile.Read(ref pendingDirs) <= 0)
                            {
                                Volatile.Write(ref done, 1);
                                workSignal.Set();
                                break;
                            }
                            workSignal.WaitOne(5);
                            continue;
                        }

                        Interlocked.Increment(ref scannedFolders);
                        allDirs.Add(dir);
                        latestPath = dir.FullPath;

                        string dirPrefix = dir.FullPath.EndsWith("\\") ? dir.FullPath : dir.FullPath + "\\";
                        bool isWinSxS = dir.FullPath.IndexOf(@"\Windows\WinSxS", StringComparison.OrdinalIgnoreCase) >= 0;

                        string searchPattern = ToExtendedPath(dirPrefix + "*");
                        NativeMethods.WIN32_FIND_DATAW data;
                        IntPtr handle = NativeMethods.FindFirstFileExW(
                            searchPattern, NativeMethods.FINDEX_INFO_LEVELS.FindExInfoBasic, out data,
                            NativeMethods.FINDEX_SEARCH_OPS.FindExSearchNameMatch, IntPtr.Zero, NativeMethods.FIND_FIRST_EX_LARGE_FETCH);

                        if (handle == NativeMethods.INVALID_HANDLE_VALUE)
                        {
                            int err = Marshal.GetLastWin32Error();
                            if (err != 2 && err != 18)
                            {
                                Interlocked.Increment(ref skippedCount);
                                dir.Error = "Access denied or unavailable (Win32 " + err + ")";
                            }
                        }
                        else
                        {
                            try
                            {
                                long dirBytes = 0;
                                int dirFileCount = 0;
                                long dirMinTopSize = 0;

                                do
                                {
                                    string name = data.cFileName;
                                    if (name == "." || name == "..") continue;
                                    uint attrs = data.dwFileAttributes;
                                    if ((attrs & NativeMethods.FILE_ATTRIBUTE_REPARSE_POINT) != 0) continue;

                                    if ((attrs & NativeMethods.FILE_ATTRIBUTE_DIRECTORY) != 0)
                                    {
                                        var sub = new DirNode
                                        {
                                            Name = name,
                                            FullPath = dirPrefix + name,
                                            Depth = dir.Depth + 1,
                                            ModifiedMs = FileTimeToUnixMs(data.ftLastWriteTime)
                                        };
                                        dir.SubDirs.Add(sub);
                                        Interlocked.Increment(ref pendingDirs);
                                        queue.Enqueue(sub);
                                        workSignal.Set();
                                    }
                                    else
                                    {
                                        long logicalSize = ((long)data.nFileSizeHigh << 32) | data.nFileSizeLow;
                                        long size = GetPhysicalSizeIfNeeded(ToExtendedPath(dirPrefix + name), attrs, logicalSize);
                                        if (isWinSxS && dir.Depth >= 3) size = 0;

                                        string extLower;
                                        int catId = FastGetCategory(name, out extLower);

                                        dirBytes += size;
                                        dirFileCount += 1;
                                        localCatBytes[catId] += size;
                                        localCatCounts[catId] += 1;

                                        bool needDirTop = dir.Depth < 5 && (dir.TopFiles.Count < 40 || size > dirMinTopSize);
                                        bool needGlobalTop = size > 0 && (localTopFiles.Count < 60 || size > localMinTopSize);

                                        if (needDirTop || needGlobalTop)
                                        {
                                            var fe = new FileEntry
                                            {
                                                Name = name, FullPath = dirPrefix + name, Size = size,
                                                Extension = extLower, CategoryId = catId,
                                                ModifiedMs = FileTimeToUnixMs(data.ftLastWriteTime)
                                            };
                                            if (needDirTop)
                                            {
                                                InsertTopFile(dir.TopFiles, fe, 40);
                                                if (dir.TopFiles.Count >= 40) dirMinTopSize = dir.TopFiles[dir.TopFiles.Count - 1].Size;
                                            }
                                            if (needGlobalTop)
                                            {
                                                InsertTopFile(localTopFiles, fe, 60);
                                                if (localTopFiles.Count >= 60) localMinTopSize = localTopFiles[localTopFiles.Count - 1].Size;
                                            }
                                        }
                                    }
                                }
                                while (NativeMethods.FindNextFileW(handle, out data));

                                dir.DirectFileBytes = dirBytes;
                                dir.DirectFileCount = dirFileCount;
                                Interlocked.Add(ref scannedFiles, dirFileCount);
                                Interlocked.Add(ref scannedBytes, dirBytes);
                            }
                            finally { NativeMethods.FindClose(handle); }
                        }

                        if (Interlocked.Decrement(ref pendingDirs) <= 0)
                        {
                            Volatile.Write(ref done, 1);
                            workSignal.Set();
                        }
                    }

                    lock (topLock)
                    {
                        for (int i = 0; i < 9; i++) { catBytes[i] += localCatBytes[i]; catCounts[i] += localCatCounts[i]; }
                        for (int i = 0; i < localTopFiles.Count; i++)
                        {
                            if (globalTopFiles.Count < 60 || localTopFiles[i].Size > globalMinTopSize)
                            {
                                InsertTopFile(globalTopFiles, localTopFiles[i], 60);
                                if (globalTopFiles.Count >= 60) globalMinTopSize = globalTopFiles[globalTopFiles.Count - 1].Size;
                            }
                        }
                    }
                });
                threads[t].Start();
            }

            for (int t = 0; t < workerCount; t++) threads[t].Join();
            Volatile.Write(ref done, 1);
            enumWatch.Stop();

            bool wasPaused = Volatile.Read(ref pauseRequested) == 1 && !queue.IsEmpty;
            string savedPauseFile = null;
            if (wasPaused)
            {
                savedPauseFile = outputPath + ".pause";
                using (var pw = new StreamWriter(savedPauseFile, false, Encoding.UTF8))
                {
                    var sb = new StringBuilder();
                    sb.Append(targetPath).Append('|').Append(scannedFiles).Append('|').Append(scannedFolders)
                      .Append('|').Append(scannedBytes).Append('|').Append(skippedCount);
                    for (int i = 0; i < 9; i++) sb.Append('|').Append(catBytes[i]);
                    for (int i = 0; i < 9; i++) sb.Append('|').Append(catCounts[i]);
                    pw.WriteLine(sb.ToString());
                    DirNode rem;
                    while (queue.TryDequeue(out rem)) pw.WriteLine(rem.FullPath);
                }
            }

            var aggWatch = Stopwatch.StartNew();
            var dirList = new List<DirNode>(allDirs);
            dirList.Sort(delegate(DirNode a, DirNode b) { return b.Depth.CompareTo(a.Depth); });

            var topFolders = new List<DirNode>(48);
            for (int i = 0; i < dirList.Count; i++)
            {
                var d = dirList[i];
                long totalB = d.DirectFileBytes;
                int totalF = d.DirectFileCount;
                int totalD = 0;
                for (int j = 0; j < d.SubDirs.Count; j++)
                {
                    var sub = d.SubDirs[j];
                    totalB += sub.TotalBytes;
                    totalF += sub.TotalFiles;
                    totalD += 1 + sub.TotalFolders;
                }
                d.TotalBytes = totalB;
                d.TotalFiles = totalF;
                d.TotalFolders = totalD;
                if (d.Depth > 0 && totalB > 0) InsertTopDir(topFolders, d, 40);
            }

            globalTopFiles.Sort(delegate(FileEntry a, FileEntry b) { return b.Size.CompareTo(a.Size); });
            topFolders.Sort(delegate(DirNode a, DirNode b) { return b.TotalBytes.CompareTo(a.TotalBytes); });
            var safeCleanup = CollectSafeCleanup(dirList, globalTopFiles);
            aggWatch.Stop();

            long totalDurationMs = Math.Max(1, totalWatch.ElapsedMilliseconds);
            long filesPerSec = totalDurationMs > 0 ? (scannedFiles * 1000L) / totalDurationMs : scannedFiles;
            WriteOutputJson(outputPath, root, scannedFiles, scannedFolders, skippedCount, totalDurationMs, enumWatch.ElapsedMilliseconds, aggWatch.ElapsedMilliseconds, filesPerSec, "win32_parallel", wasPaused, savedPauseFile, catBytes, catCounts, scannedBytes, globalTopFiles, topFolders, safeCleanup);
            return 0;
        }

        private static void WriteJsonStr(StreamWriter sw, string s)
        {
            sw.Write('"');
            if (s != null)
            {
                for (int i = 0; i < s.Length; i++)
                {
                    char ch = s[i];
                    if (ch == '"') sw.Write("\\\"");
                    else if (ch == '\\') sw.Write("\\\\");
                    else if (ch == '\b') sw.Write("\\b");
                    else if (ch == '\f') sw.Write("\\f");
                    else if (ch == '\n') sw.Write("\\n");
                    else if (ch == '\r') sw.Write("\\r");
                    else if (ch == '\t') sw.Write("\\t");
                    else if (ch < 32) sw.Write("\\u" + ((int)ch).ToString("x4"));
                    else sw.Write(ch);
                }
            }
            sw.Write('"');
        }

        private static void WriteFileJson(StreamWriter sw, FileEntry f)
        {
            sw.Write("{\"name\":"); WriteJsonStr(sw, f.Name);
            sw.Write(",\"path\":"); WriteJsonStr(sw, f.FullPath);
            sw.Write(",\"size\":"); sw.Write(f.Size);
            sw.Write(",\"isDirectory\":false,\"fileCount\":1,\"folderCount\":0,\"extension\":"); WriteJsonStr(sw, f.Extension);
            sw.Write(",\"category\":\""); sw.Write(CategoryNames[f.CategoryId]);
            sw.Write("\",\"modifiedAt\":"); sw.Write(f.ModifiedMs);
            sw.Write("}");
        }

        private static void WriteDirSummaryJson(StreamWriter sw, DirNode d)
        {
            sw.Write("{\"name\":"); WriteJsonStr(sw, d.Name);
            sw.Write(",\"path\":"); WriteJsonStr(sw, d.FullPath);
            sw.Write(",\"size\":"); sw.Write(d.TotalBytes);
            sw.Write(",\"isDirectory\":true,\"fileCount\":"); sw.Write(d.TotalFiles);
            sw.Write(",\"folderCount\":"); sw.Write(d.TotalFolders);
            sw.Write(",\"extension\":\"\",\"category\":\"other\",\"modifiedAt\":"); sw.Write(d.ModifiedMs);
            sw.Write("}");
        }

        private static void WriteDirJson(StreamWriter sw, DirNode d, int depth, int maxChildDepth)
        {
            sw.Write("{\"name\":"); WriteJsonStr(sw, d.Name);
            sw.Write(",\"path\":"); WriteJsonStr(sw, d.FullPath);
            sw.Write(",\"size\":"); sw.Write(d.TotalBytes);
            sw.Write(",\"isDirectory\":true,\"fileCount\":"); sw.Write(d.TotalFiles);
            sw.Write(",\"folderCount\":"); sw.Write(d.TotalFolders);
            sw.Write(",\"extension\":\"\",\"category\":\"other\",\"modifiedAt\":"); sw.Write(d.ModifiedMs);
            if (d.Error != null) { sw.Write(",\"error\":"); WriteJsonStr(sw, d.Error); }

            if (depth < maxChildDepth)
            {
                var children = new List<object>(d.SubDirs.Count + d.TopFiles.Count);
                for (int i = 0; i < d.SubDirs.Count; i++) children.Add(d.SubDirs[i]);
                for (int i = 0; i < d.TopFiles.Count; i++) children.Add(d.TopFiles[i]);
                children.Sort(delegate(object a, object b)
                {
                    long sa = (a is DirNode) ? ((DirNode)a).TotalBytes : ((FileEntry)a).Size;
                    long sb = (b is DirNode) ? ((DirNode)b).TotalBytes : ((FileEntry)b).Size;
                    return sb.CompareTo(sa);
                });

                int limit = Math.Min(children.Count, 80);
                sw.Write(",\"children\":[");
                for (int i = 0; i < limit; i++)
                {
                    if (i > 0) sw.Write(",");
                    var item = children[i];
                    if (item is DirNode) WriteDirJson(sw, (DirNode)item, depth + 1, maxChildDepth);
                    else WriteFileJson(sw, (FileEntry)item);
                }
                sw.Write("]");
            }
            else sw.Write(",\"children\":[]");
            sw.Write("}");
        }
    }
}
