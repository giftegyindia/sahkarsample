# Sahkar: site + admin dashboard

Isme ek poora chalne wala app hai:
- Public website (live rates, state-wise rates, products, order on WhatsApp)
- Admin dashboard (/admin/) jahan se product, price, image, margin, state rates aur settings badalte ho
- Server jo live rate laata hai, data save karta hai aur images rakhta hai

Admin jo bhi badalta hai, wo turant site par dikhta hai. Koi file edit nahi karni.

## 1. Apne computer par chalana (test ke liye)
1. nodejs.org se Node.js (version 18 ya naya) install karein.
2. Is folder mein terminal kholein:
       npm install
       npm start
3. Terminal mein "Sahkar running on port 3000" dikhe to site chal rahi hai. (Is terminal ko band mat karna.)
4. Browser mein kholein: http://localhost:3000  (site)  aur  http://localhost:3000/admin/  (admin)
5. PEHLI BAAR admin kholne par "Pehli baar setup" ka form aayega. Wahan apna username aur password khud chunkar account banayein. Koi password dhundhna nahi padta.
6. Uske baad hamesha username/password se login karein.

## 2. Internet par live karna
Is app ko ek aisi hosting chahiye jo Node.js chalaye aur data folder ko hamesha ke liye save rakhe:
- Koi bhi chhota Linux VPS: Node.js install karein, folder upload karein, `npm install`, phir `pm2 start server.js`. Saath mein Caddy ya nginx se HTTPS lagayein.
- Node.js app hosting (cPanel "Setup Node.js App", Render, Railway jaise): start command `npm start`. Dhyan rakhein ki data folder persistent disk par ho, warna restart par products aur images ud jaayenge.
HTTPS zaroor lagayein, kyunki admin ka password bina HTTPS ke surakshit nahi.

Environment variables (hosting ke panel mein set karein):
    PORT             : port (aksar hosting khud deti hai)
    DATA_DIR         : jahan db.json aur images save hon, jaise /var/data/sahkar (persistent disk par)
    ADMIN_USER       : pehli baar ka admin naam (default admin)
    ADMIN_PASSWORD   : (optional) pehli baar ka admin password. Na doge to /admin/ par setup form se account banta hai. Hosting par site live karte hi turant /admin/ kholkar account bana lein.
    SESSION_SECRET   : koi lamba random text (na doge to apne aap ban jaata hai)
MOCK_RATES kabhi production mein set na karein. Woh sirf test ke liye nakli rate deta hai.

## 2b. Naye features (ek nazar mein)
Customers ke liye: state-wise rate, daily change % aur 24 ghante ka chart, jewellery price calculator, tola/gram converter, order tracking (ID + mobile se), rate alert, sell request (photo ke saath), Hindi/Gujarati/English, dealer login, har state ka alag SEO page (/gold-rate-today/rajasthan), aur phone par install hone wali app (PWA).
Aapke liye (admin): naye order ka Telegram alert, stock ginti, GST invoice aur quotation (Print > Save as PDF), dealer ke alag premium, sell requests, rate alerts, daily trading register, kharcha aur udhaar ka hisaab, daily rate card poster, staff logins (owner/manager/staff), 2-step login, activity log, aur roz ka apne aap backup.

## 3. Admin dashboard kaise use karein (/admin/)
- Products: Add product dabayein, naam, metal, weight, purity, making charge bharein, image chunein. Price "Auto" (live rate se banta hai) ya "Fixed" (aap khud likhte ho). Featured tick karne par home page par dikhega.
- Rates & margin: Premium (bechte waqt upar) aur Buy spread (kharidte waqt kam), import duty. Mode "Manual" mein aap apna rate khud likh sakte ho (agar live feed band ho ya aapko supplier ka rate chalana ho).
- State-wise rates: har state ke liye 10 g gold par + ya - rupaye. 0 matlab sab jagah same. Yahan Rajasthan, Delhi, Gujarat, har state ya UT ka alag rate set hota hai.
- Business settings: naam, WhatsApp, phone, address, GSTIN, GST rate, about, aur ek announcement banner.
- Orders: customer ne site par Order dabaya to yahan record banta hai. Status badal sakte ho.
- Account: username aur password badalna.

## 4. Backup
DATA_DIR folder ko copy karke rakhein (db.json aur uploads). Wahi aapka poora data hai.

## 5. Jo dhyan rakhna hai
- Live rate: international spot (gold-api.com) x USD/INR (open.er-api.com, ghante mein ek baar) x (1 + import duty) + aapka premium. Rate ya feed na mile to site "—" dikhati hai.
- State-wise rate: koi free feed har state ka alag rate nahi deta. Isliye site sabhi states par ek hi reference rate dikhati hai, aur aap admin mein jis state ke liye farak chahiye wo jod sakte ho.
- Data ek JSON file mein hai. Hazaron products tak theek hai. Bahut bade scale par database lagana padega.
- Admin login 5 galat koshish ke baad 10 minute ke liye band ho jaata hai. Images sirf JPG, PNG, WEBP, max 3 MB.
- Policies page ka text template hai. Launch se pehle vakeel/CA se check karwayein (KYC, GST invoice, PMLA).

## 6. Naye features kaise chalayein
- Telegram alert: Telegram mein @BotFather se bot banayein, token copy karein. Bot ko ek message bhejein, phir @userinfobot se apna chat ID lein. Admin > Settings > "Phone par alerts" mein dono daalein, Save dabayein, phir "Test message".
- Stock ginti: Product edit mein "Stock ginti on" tick karein aur stock bharein. Order "confirmed" karne par stock ghatta hai, "cancelled" karne par wapas badhta hai. Stock 0 hone par site par "Out of stock" dikhta hai.
- Invoice/Quote: Orders tab mein "Invoice" ya "Quote" dabayein, naya page khulega, wahan "Print / Save as PDF". Invoice number apne aap (INV-00001...) banta hai. HSN code (sona 7108, chandi 7106, platinum 7110) aur GST ki line apne CA se zaroor check karwayein.
- Dealer rates: Dealers tab mein dealer banayein (premium kam rakhein). Dealer ko 8 akshar ka code dein. Wo site ke neeche "Dealer login" mein code daalega aur use kam premium ka rate dikhega.
- Rate card: Rate card tab mein state chunkar poster banayein, "PNG download" karke WhatsApp status par lagayein.
- 2-step login: Account tab > "2-step chalu karein". Google Authenticator ya kisi bhi authenticator app mein dikhayi gayi key daalein, 6 digit code se confirm karein. Phone kho jaaye to owner Staff tab se "2-step reset" kar sakta hai. Khud owner ka phone kho jaaye to DATA_DIR/db.json mein us user ka "totp" null kar dein.
- Staff: Owner sab kuch. Manager products, rates, dealers, register, ledger aur orders. Staff sirf orders, sell requests aur alerts.
- Daily change % aur chart: server har 5 minute rate save karta hai. Pehle din chart nahi dikhega, kuch ghante baad aur agle din se "aaj ka change" dikhne lagega. Server band rahe to us beech ka data nahi banta.
- Rate alert: customer target daalta hai. Rate us par pahunchne par aapko Telegram message aur Admin > Rate alerts mein "triggered" dikhta hai. Customer ko khud WhatsApp par batayein. Apne aap WhatsApp bhejne ke liye WhatsApp Business API (paid) alag se lagani padegi.
- PWA: phone ke browser mein site kholkar "Add to Home screen" dabayein. Install ke liye site HTTPS par honi chahiye.

## 7. Jo is version mein jaan-boojhkar nahi hai
Online payment (UPI/gateway) aur customer ke KYC documents upload. Bullion mein payment aur KYC ke alag niyam hote hain, isliye shuru mein order WhatsApp par hi confirm karein.

## 8. Login ki dikkatein
- "Password bhool gaya / login nahi ho raha": site band karein (terminal mein Ctrl+C), phir yeh chalayein:
      node reset-admin.js NayaPassword123
  Isse owner ka password badal jaata hai aur 2-step bhi band ho jaata hai. Phir site chalakar naye password se login karein.
- "2-step code kahan se aayega": code sirf tab poocha jaata hai jab aapne Account tab mein 2-step khud chalu kiya ho. Chalu karne par QR dikhta hai, use Google Authenticator se scan karein. Chalu nahi kiya to sirf username aur password lagta hai.

## 9. Version 4: naye features (price formula, PDF, dealer, product page)
- Price formula (Admin > Price formula): commission, stamp duty, handling, packaging jaise charges khud jodein. Har charge: % ya per gram / per 10 g / per kg / per piece, kis metal par, bechte waqt ya kharidte waqt ya dono, sirf coin ya sirf bar, dealer ko lagega ya nahi, customer ko dikhega ya chhupa rahega. Neeche Preview mein dikhta hai ki rate kaise bana. Site ke home par bhi customer ko "How your price is built" bar dikhta hai (chhupe hue charges "Service & handling" mein mil jaate hain).
- Customer se kharidna (Sell to us): Price formula mein har metal ka buy-back margin % (rate se kitna kam), purane zewar par melting loss %, aur testing fee set karein. Site ka "Sell to us" page isi se payout nikalta hai. Pehle diye hue 1% / 3% / 3% sirf shuruaati values hain, apne hisaab se badlein.
- Price round karna: Price formula mein ₹1 / 5 / 10 / 50 / 100.
- PDF aur Excel downloads: Orders, Register, Kharcha/Udhaar, Sell requests aur Customers har jagah "PDF download" aur "Excel (CSV)" button hai (date range ke saath). Har order ka Quote PDF aur Invoice PDF alag se. Invoice mein CGST/SGST ya IGST tab dikhta hai jab Settings mein aapka state bhara ho aur customer ne order mein apna state chuna ho. Amount in words, round off, payment baaki, bank details aur terms bhi chhapte hain. HSN code aur GST ki line apne CA se check karwayein.
- Payment status: Orders tab mein "Payment" ya "Poora mila" dabayein. Invoice par paid/baaki dikhta hai.
- Dashboard: aaj ke orders, payment baaki, kam stock, naye messages, dealer applications aur pichle 7 din ka chart.
- Dealer zone (site par /#dealer): dealer login, "dealer banne ke liye apply" form, dealer ka dashboard (apne rates, orders, price list PDF). Admin > Dealers mein applications dikhti hain, "Approve" karte hi code banta hai aur "WhatsApp code" button se bhej sakte hain.
- Product page: har product ka alag detail page (/#p-ID) jisme 4 tak photos, detail description, price ka breakdown, buy-back value aur related products hain. Admin mein product edit karte waqt photos jodein ya hatayein.
- State-wise rate: Admin > State-wise mein har state ke liye gold (₹/10 g) aur silver (₹/kg) ka farak. Site par state chunte hi tiles par shimmer ke saath us state ka rate aata hai, aur grid mein kisi bhi state par tap karke chun sakte hain.
- About, Contact, Calculators: About page Settings ke about/mission/founded se bharta hai. Contact page par WhatsApp, call, email, address (Maps link), timing aur message form hai; messages Admin > Messages mein aate hain. Calculators ke 4 alag pages hain (price, jewellery, weight, savings planner).
- Chhote sudhaar: order ka price 10 minute (Settings mein badal sakte hain) tak valid rehta hai aur timer ke baad apne aap refresh hota hai; ₹ upar PAN ki chetavani; weekend par "international market band, last close rate" ka note; WhatsApp ka floating button; order ID customer ko dikhti hai aur WhatsApp message mein jaati hai.
