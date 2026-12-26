# Agent Studio ⚡

เว็บแอปเอเจนต์ AI แบบ static — โฮสต์บน **GitHub Pages** ได้ทันที ไม่ต้องมี build step หรือ backend
มีระบบสมาชิก, โปรไฟล์, สกิล (system prompt), แชทกับโมเดลแบบ streaming, รันโค้ดในแซนด์บ็อกซ์ และหน้าแอดมินครบ

## ฟีเจอร์

| ส่วน | รายละเอียด |
|---|---|
| Landing page | หน้าแรกแบบเว็บ SaaS — hero, ฟีเจอร์, พรีวิว toolkit, ส่วน "ไม่มีการกรอง", FAQ, ปุ่มเข้าใช้งาน |
| สมัครสมาชิก / ล็อกอิน | รหัสผ่านเก็บเป็น PBKDF2-SHA256 (150k รอบ) + salt, session อายุ 7 วัน (ผ่าน modal บน landing) |
| แอดมิน | ผู้สมัครคนแรกของเว็บกลายเป็นแอดมินอัตโนมัติ — จัดการผู้ใช้ (ตั้งแอดมิน / ระงับ / ตั้งรหัสผ่านใหม่ / ลบ), ดูสถิติ, ตั้งชื่อเว็บ, เปิด-ปิดรับสมัคร |
| โปรไฟล์ | เปลี่ยนชื่อ, ไบโอ, อวาตาร์ (emoji + สี), เปลี่ยนรหัสผ่าน |
| สกิล | สร้าง/แก้ไข/ลบชุด system prompt, สกิลสาธารณะ (แอดมินตั้งได้) + สกิลส่วนตัว, seed 8 ตัว (รวม Pentest Assistant, CTF Coach) |
| Pentest Toolkit | 63 เครื่องมือใน 8 หมวด (Recon, Web, Exploitation, AD, Network, Cloud, Blue Team, Resources) — คำสั่งพร้อมคัดลอก, ค้นหา, กรองหมวด, ปุ่ม "ถาม AI เกี่ยวกับ tool นี้" |
| แชทเอเจนต์ | เลือกสกิล + โมเดล, streaming คำตอบ, เก็บประวัติแชท, markdown + code block |
| รันโค้ด | JavaScript runner (console.log จับผลลัพธ์) และ HTML preview — รันใน `<iframe sandbox="allow-scripts">` แยก origin |
| รันโค้ดจากคำตอบ | ปุ่ม **▶ รัน** บน code block ภาษา JS ในข้อความของเอเจนต์ กดแล้วเห็นผลลัพธ์ใต้บล็อกทันที |
| ตั้งค่า AI (BYOK) | OpenRouter / OpenAI-compatible / Google Gemini / Anthropic — คีย์เก็บใน `localStorage` ของผู้ใช้ ส่งตรงไปผู้ให้บริการ |

## เรื่อง "ไม่มีการกรอง"

- ตัวเว็บเป็นไคลเอนต์ล้วน: ไม่มีการกรอง/แก้ไขคำตอบ และ **ไม่มีชุด prompt สำเร็จรูปที่บังคับทิศทางโมเดล**
- สกิลทุกอันคือ system prompt ที่ผู้ใช้เขียนเอง แก้ได้ตลอด
- เลือกผู้ให้บริการ/โมเดลเองได้ รวมถึงโมเดล open-weight ผ่าน OpenRouter (พิมพ์ชื่อโมเดลเองได้)
- ข้อความส่งตรงจากเบราว์เซอร์ไปยังผู้ให้บริการที่ผู้ใช้เลือก — ไม่มี backend กลางให้เก็บ log
- สิ่งที่โมเดลตอบเป็นไปตามนโยบายของผู้ให้บริการและ system prompt ของผู้ใช้

## ใช้งานบน GitHub Pages

1. อัปโหลดโฟลเดอร์นี้ขึ้น repo (branch `main`) — ไฟล์ทั้งหมดอยู่ที่ root
2. ไปที่ **Settings → Pages** → Source: **Deploy from a branch** → Branch: `main` / `/ (root)` → Save
3. รอ 1–2 นาที จะได้ URL `https://<username>.github.io/<repo>/`
4. เปิดเว็บ → **สร้างบัญชีแอดมินคนแรก** (ทำทันทีหลัง deploy เพราะใครเปิดก่อนจะได้เป็นแอดมิน)
5. ไปที่ **ตั้งค่า AI** → ใส่ API key ของคุณ → เริ่มแชทได้เลย

> ต้องใช้ HTTPS หรือ localhost เพื่อให้ `crypto.subtle` (PBKDF2) ทำงาน — GitHub Pages เป็น HTTPS อยู่แล้ว
> ถ้าทดสอบในเครื่อง: `python3 -m http.server 8080` แล้วเปิด `http://localhost:8080`

## โครงสร้างไฟล์

```
index.html            shell หน้าเว็บ + ฟอนต์
assets/styles.css     ธีม dark + responsive
assets/store.js       localStorage DB, PBKDF2, session, ค่าเริ่มต้น
assets/agent.js       streaming client ของ 4 ผู้ให้บริการ
assets/markdown.js    markdown renderer + code block + ปุ่มรัน
assets/sandbox.js     ตัวรัน JS/HTML ใน iframe sandbox
assets/toolkit.js     ข้อมูลเครื่องมือ Pentest 63 รายการ (คำสั่ง + ลิงก์)
assets/app.js         UI logic ทั้งหมด (landing, auth, chat, toolkit, skills, runner, profile, admin)
.nojekyll             ให้ Pages เสิร์ฟไฟล์ตามจริง
```

## ข้อจำกัดที่ควรรู้ (โหมดสาธิต)

- ข้อมูลทั้งหมด (ผู้ใช้, แชท, สกิล) อยู่แค่ใน `localStorage` ของเบราว์เซอร์แต่ละเครื่อง — **ไม่ sync ข้ามอุปกรณ์** และผู้ใช้จริงหลายคนบนเว็บสาธารณะจะไม่เห็นข้อมูลกัน
- สิทธิ์แอดมินเป็นเพียง client-side — ใครแก้ JS ในเบราว์เซอร์ตัวเองก็ข้ามได้ เหมาะกับเดโม/ใช้ส่วนตัว
- อย่าใช้เก็บข้อมูลอ่อนไหวหรือรหัสผ่านจริง
- อยากได้ระบบหลายผู้ใช้จริง: ต่อ backend เช่น **Supabase** (auth + Postgres + RLS) หรือ Firebase แล้วสลับ `store.js` ให้เรียก API แทน localStorage — โครงสร้าง UI ใช้ต่อได้เลย
- คีย์ API อยู่ในเบราว์เซอร์ผู้ใช้ (BYOK) — อย่าใส่คีย์ส่วนตัวลงในโค้ดหรือ repo

## ความเป็นส่วนตัว

- ไม่มี analytics, ไม่มี tracker, ไม่มีเซิร์ฟเวอร์ของเรา
- ข้อความแชทส่งตรงจากเบราว์เซอร์ไปยังผู้ให้บริการโมเดลที่ผู้ใช้เลือกเท่านั้น
