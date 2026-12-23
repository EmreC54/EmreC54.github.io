using Garage.Csharp.Components;
using Microsoft.AspNetCore.Components.Web;
using Microsoft.AspNetCore.Components.WebAssembly.Hosting;

// Her deney ayrı bir Blazor bileşeni. Hepsi burada kaydedilir; hangisinin nereye yerleşeceğine sayfa karar verir
// (assets/js/csharp.js), yalnız açılan sekmeninki eklenir:  Blazor.rootComponents.add(öğe, 'cs-di', { lang: 'tr' })
const string Ready = "csharpHazir";     // sayfadaki işlev: .NET bileşen eklemeye hazır olunca Blazor çağırır

var builder = WebAssemblyHostBuilder.CreateDefault(args);
builder.RootComponents.RegisterForJavaScript<LifetimesLab>("cs-di", Ready);
builder.RootComponents.RegisterForJavaScript<AwaitingLab>("cs-async", Ready);
builder.RootComponents.RegisterForJavaScript<MiddlewareLab>("cs-boru", Ready);
builder.RootComponents.RegisterForJavaScript<QueriesLab>("cs-linq", Ready);
builder.RootComponents.RegisterForJavaScript<AllocationsLab>("cs-bellek", Ready);
await builder.Build().RunAsync();
