param(
    [Parameter(Mandatory)][string]$Executable,
    [Parameter(Mandatory)][string]$Icon
)

$ErrorActionPreference = 'Stop'
if (-not ('MnjsExecutableIcon' -as [type])) {
    Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;

public static class MnjsExecutableIcon
{
    private const int IconResource = 3;
    private const int GroupIconResource = 14;
    private const ushort ElectronResourceLanguage = 1033;

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern IntPtr BeginUpdateResource(string path, bool deleteExisting);

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern bool UpdateResource(IntPtr handle, IntPtr type, IntPtr name,
        ushort language, byte[] data, uint size);

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern bool EndUpdateResource(IntPtr handle, bool discard);

    public static void Apply(string executable, string iconPath)
    {
        byte[] icon = File.ReadAllBytes(iconPath);
        if (icon.Length < 6 || BitConverter.ToUInt16(icon, 0) != 0 || BitConverter.ToUInt16(icon, 2) != 1)
            throw new InvalidDataException("Expected a Windows icon file.");
        int count = BitConverter.ToUInt16(icon, 4);
        int directoryEnd = 6 + count * 16;
        if (count == 0 || directoryEnd > icon.Length)
            throw new InvalidDataException("Invalid icon directory.");

        IntPtr handle = BeginUpdateResource(executable, false);
        if (handle == IntPtr.Zero) throw new Win32Exception();
        bool ready = false;
        try
        {
            byte[] group = new byte[6 + count * 14];
            Buffer.BlockCopy(icon, 0, group, 0, 6);
            for (int index = 0; index < count; index++)
            {
                int entry = 6 + index * 16;
                int groupEntry = 6 + index * 14;
                int length = BitConverter.ToInt32(icon, entry + 8);
                int offset = BitConverter.ToInt32(icon, entry + 12);
                if (length <= 0 || offset < directoryEnd || offset > icon.Length - length)
                    throw new InvalidDataException("Invalid icon frame.");
                ushort id = (ushort)(index + 1);
                byte[] frame = new byte[length];
                Buffer.BlockCopy(icon, offset, frame, 0, length);
                WriteResource(handle, IconResource, id, frame);
                Buffer.BlockCopy(icon, entry, group, groupEntry, 12);
                Buffer.BlockCopy(BitConverter.GetBytes(id), 0, group, groupEntry + 12, 2);
            }
            WriteResource(handle, GroupIconResource, 1, group);
            ready = true;
        }
        finally
        {
            bool completed = EndUpdateResource(handle, !ready);
            if (ready && !completed) throw new Win32Exception();
        }
    }

    private static void WriteResource(IntPtr handle, int type, int id, byte[] data)
    {
        if (!UpdateResource(handle, new IntPtr(type), new IntPtr(id),
            ElectronResourceLanguage, data, (uint)data.Length))
            throw new Win32Exception();
    }
}
'@
}

[MnjsExecutableIcon]::Apply((Resolve-Path -LiteralPath $Executable).Path, (Resolve-Path -LiteralPath $Icon).Path)
