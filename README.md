# Bütçe — Gelir Gider

Sade, hızlı ve çevrimdışı çalışan gelir gider takibi. Uygulama değildir; tarayıcıda açılan tek sayfalık bir web uygulamasıdır ve iPhone'da **Ana Ekrana Ekle** ile gerçek bir uygulama gibi kullanılır.

- Tüm kayıtlar **yalnızca cihazda** saklanır (sunucu, hesap, kayıt yoktur).
- Açılışta **PIN** ile kilit; istenirsa **Face ID** ile tek dokunuşta açılış.
- İlk açılıştan sonra **internetsiz** çalışır.
- **Fişten Ekle:** fişin fotoğrafını çek; tutarı, tarihi ve işletme adını cihaz içi OCR ile okur, kategoriyi (Market, Yemek, Ulaşım…) otomatik seçer ve kayıt formunu doldurur. Fotoğraf hiçbir yere gönderilmez.
- **Gruplama (Hareketler):** *Liste* (güne göre), *Açıklama* (aynı açıklamalı kayıtlar tek grupta — ör. bütün "Selçuk"lar) ve *Kategori* (ör. bütün Market harcamaları) görünümleri; Tüm zamanlar / Bu ay kapsamı, grup toplamları, katlanır gruplar.
- **Gelir / Gider kartlarına dokun:** Özet'teki Gelir veya Gider kartı doğrudan o türle ekleme ekranını açar (tutar alanı odaklı).
- **Kategori zorunlu değil:** Sadece açıklama yazıp kaydedebilirsin (0 ₺ kayıt; bakiyeyi etkilemez, listelerde görünür). Kategori seçmezsen açıklamadan otomatik tahmin edilir (ör. "market" → Market, "maaş" → Maaş), olmazsa "Diğer"; formda hangi kategorinin seçileceği canlı gösterilir.
- **Sık kullanılanlar:** Özet ekranında en az 2 kez aynı açıklama+kategori+tutarla girilen kalemler (ör. "Selçuk −500,00 ₺") tek dokunuşla bugünün tarihine eklenir; yanlışsa "Geri Al". Hiç tekrar yoksa "Son kullanılanlar" gösterilir.
- **Hesap defteri (kişi sayfaları):** Açıklamasına bir kişi/hesap adı yazılan kayıtlar (ör. "Selçuk") o kişi için bir **alınan / verilen** sayfası açar: sayfada Alınan (gelir), Verilen (gider), bakiye ve tüm kayıtlar; Özet'teki "Hesaplar" bölümünden tek dokunuşla ulaşılır.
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
| `vendor/tesseract/` | Fiş okuma motoru (Tesseract.js + Türkçe/İngilizce dil verisi); tamamı cihazda çalışır |
| `icons/` | Uygulama ikonları |

## Fişten Ekleme nasıl çalışır?

1. Özet ekranında **Fişten Ekle**'ye dokun, fişin fotoğrafını çek veya galeriden seç.
2. Fotoğraf cihazda gri tonlamaya çevrilip okunur (ilk kullanımda ~9 MB motor bir kez indirilir ve önbellekte kalır).
3. Uygulama **genel toplam / ödenecek tutar** satırını, tarihi ve işletme adını arar; işletme adı ve fiş metnine göre kategoriyi seçer.
4. Kayıt formu doldurulmuş olarak açılır; bilgileri kontrol edip **Kaydet**'e dokunursun.

Fişten toplam okunamazsa form açılır ama tutar boş kalır; elle tamamlarsın.

## Gruplama nasıl çalışır? (Hareketler)

- **Liste:** klasik gün gün görünüm (seçili ay).
- **Açıklama:** aynı açıklamaya sahip kayıtlar tek kartta toplanır. Büyük/küçük harf ve boşluk farkı gözetilmez ("Selçuk", "selçuk", "SELÇUK" aynı grup). Açıklaması boş kayıtlar kategori adıyla gruplanır (ör. boş açıklamalı Market = "Market" grubu).
- **Kategori:** aynı kategori (gelir/gider ayrı) tek kartta toplanır; grup simgesi kategorinin simgesidir.

Her grup kartında kayıt sayısı ve net toplam (gelir − gider) görünür; karta dokununca kayıtlar açılır. **Tüm zamanlar** tüm ayları birlikte gruplar, **Bu ay** yalnızca seçili ayı. Görünüm ve kapsam tercihi cihazda hatırlanır.

## Hızlı ekleme kuralları

- **Gelir / Gider kartları:** Özet'te ilgili karta dokunmak o türle (Gelir ya da Gider) yeni kayıt ekranını açar; tutar alanına doğrudan yazabilirsin.
- **Sadece açıklama:** Tutar boş bırakılırsa 0 ₺ olarak kaydedilir (açıklama zorunlu). 0 ₺ kayıtlar gelir/gider toplamını ve bakiyeyi değiştirmez; listede "0,00 ₺" olarak gri görünür.
- **Otomatik kategori:** Kategori seçilmezse açıklamadaki kelimelere bakılır ("market" → Market, "kahve" → Yemek, "maaş/prim" → Maaş, "elektrik" → Fatura…). Eşleşme yoksa "Diğer" seçilir. Formda "Kategori seçmedin; açıklamadan 🛒 Market seçilecek" gibi canlı ipucu görünür; bir çipe dokunursan senin seçimin geçerli olur.
- **Sık kullanılanlar:** Aynı tür + kategori + tutar + açıklama (büyük/küçük harf farkı gözetilmez) en az iki kez kullanıldıysa Özet'te "Sık kullanılanlar" altında çıkar. Dokununca bugünün tarihine eklenir; ekranda "Geri Al" ile tek dokunuşla geri alabilirsin. Tekrar olmayan kalemler için "Son kullanılanlar" (son 4) gösterilir.

## Hesap defteri (kişi/hesap sayfaları)

Her açıklama bir "hesap" gibi çalışır. Bir kaydın açıklamasına **Selçuk** yazdıysan (büyük/küçük harf fark etmez: selçuk, SELÇUK) Selçuk için bir sayfa oluşur.

- **Özet → Hesaplar:** en yüksek hacimli 5 hesap listelenir. Her satırda *Alınan* (o adla yazılmış gelirler), *Verilen* (giderler) ve net bakiye (yeşil = alınan fazla, kırmızı = verilen fazla) görünür. "Tümü (N)" bağlantısı Hareketler → Açıklama görünümünü açar; oradaki her grup da sayfasını açar.
- **Hesap sayfası:** Üstte **hesap bakiyesi** (Alınan − Verilen), iki kart (Alınan / Verilen) ve **Alınan Ekle** / **Verilen Ekle** düğmeleri. Düğmeler o kişinin adıyla ve daha önce kullandığın kategorisiyle ön doldurulmuş formu açar. Altta kayıtlar gün gün listelenir; satıra dokunursan düzenler, silersen **Geri Al** ile geri getirirsin.
- **Ana ekran defteri:** Özet'teki Kalan bakiye / Gelir / Gider her zaman **tüm** kayıtların hesabıdır (seçili ay için). Kişi sayfaları aynı kayıtların kişi bazlı görünümüdür; sayfadan eklediğin gelir/gider ana ekran toplamlarına da yansır. "Hesaplar" bölümü ise aydan bağımsız, tüm zamanların toplamını gösterir.
- Açıklaması boş kayıtlar (ve yalnızca kategori adıyla gruplananlar) hesap sayfası oluşturmaz; Hareketler → Açıklama'da yerinde açılır.

## Gizlilik

Veriler cihazın tarayıcı depolamasında (localStorage) tutulur. PIN, PBKDF2-SHA-256 ile hash'lenir. Face ID kaydı yalnızca cihazın güvenli donanımında (Secure Enclave) durur; uygulama biyometrik veri görmez ve saklamaz.
