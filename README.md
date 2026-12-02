# Golden Cars Rent (serversiz demo)

Butun "backend" brauzerda ishlaydi (`src/localApi.js`), ma'lumotlar `localStorage`da. Server, baza va `.env` kerak emas.

```
npm install
npm run dev      # http://localhost:5173
```

## Demo kirish
| Rol | Telefon | Parol |
|---|---|---|
| Admin | +998901112233 | admin123 |
| Mijoz | +998900000001 | demo |

Mashinalar `src/seed.json`dan olinadi. Admin panelda mashina qo'shish/tahrirlash, bronlarni tasdiqlash, foydalanuvchilarni boshqarish ishlaydi.
Ma'lumotlarni tiklash: brauzerda `localStorage.removeItem("gcr_demo_db_v1")` va sahifani yangilang.

Eslatma: ma'lumotlar har bir brauzerda alohida va parollar ochiq saqlanadi, shuning uchun bu faqat demo.
