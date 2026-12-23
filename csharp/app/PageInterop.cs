using System.Runtime.InteropServices;
using Microsoft.JSInterop;

namespace Garage.Csharp;

public static class PageInterop
{
    /// <summary>Laboratuvarın başındaki satır: tarayıcıda çalışan .NET'in kendi söylediği.</summary>
    [JSInvokable]
    public static string[] Runtime() =>
    [
        RuntimeInformation.FrameworkDescription,
        RuntimeInformation.RuntimeIdentifier,
        (IntPtr.Size * 8).ToString()
    ];
}
