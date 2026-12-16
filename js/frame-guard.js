// Yönetici sayfasının başka bir siteye gömülmesini (clickjacking) engeller.
// GitHub Pages "frame-ancestors" / "X-Frame-Options" başlığı gönderemediği için koddan yapılır.
if (window.top !== window.self) {
  document.documentElement.style.display = "none";
  try { window.top.location = window.self.location.href; } catch (e) { /* farklı köken: sayfa gizli kalır */ }
}
