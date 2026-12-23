# Bütçe — Gelir Gider

Sade, hızlı ve çevrimdışı çalışan gelir gider takibi. Uygulama değildir; tarayıcıda açılan tek sayfalık bir web uygulamasıdır ve iPhone'da **Ana Ekrana Ekle** ile gerçek bir uygulama gibi kullanılır.

- Tüm kayıtlar **yalnızca cihazda** saklanır (sunucu, hesap, kayıt yoktur).
- Açılışta **PIN** ile kilit; istenirsa **Face ID** ile tek dokunuşta açılış.
- İlk açılıştan sonra **internetsiz** çalışır.
- Yedekleme: JSON yedeği (Paylaş veya indir), CSV dışa aktarma, yedekten geri yükleme.

## Kurulum (iPhone)

1. Safari'de bu sitenin adresini aç.
2. Alt çubuktaki **Paylaş** düğmesine dokun → **Ana Ekrana Ekle** → **Ekle**.
3. Ana ekrandaki **Bütçe** ikonuna dokun.
4. İlk açılışta 4–6 haneli PIN belirle. İstersen Face ID ile açmayı etkinleştir.
5. Ayarlar'dan tema ve kategorileri düzenle, yedek almayı unutma.

> Face ID'nin çalışması için sitede HTTPS gerekir (GitHub Pages HTTPS kullanır). Ayrıca iPhone'da ekran kilidi ve Face ID açık olmalıdır.

## Güncelleme

Dosyaları değiştirip push'ladıktan sonra uygulamayı iki kez kapatıp açmak yeni sürümü yükler (çevrimdışı önbellek arka planda yenilenir).

## Dosyalar

| Dosya | Görev |
| --- | --- |
| `index.html` | Arayüz iskeleti ve alt sayfalar |
| `styles.css` | Tüm görsel tasarım (açık/koyu tema) |
| `app.js` | Tüm mantık: veri, PIN, Face ID, yedekleme |
| `sw.js` | Çevrimdışı önbellek (service worker) |
| `manifest.json` | Ana ekrana ekleme bilgileri |
| `icons/` | Uygulama ikonları |

## Gizlilik

Veriler cihazın tarayıcı depolamasında (localStorage) tutulur. PIN, PBKDF2-SHA-256 ile hash'lenir. Face ID kaydı yalnızca cihazın güvenli donanımında (Secure Enclave) durur; uygulama biyometrik veri görmez ve saklamaz.
