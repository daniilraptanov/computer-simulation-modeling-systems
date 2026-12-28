# web-user-simulator

Веб-застосунок для імітації процесу веб-серфінгу користувача (послідовні переходи за списком URL із заданим часом перебування на кожній сторінці). Побудований на чистому Node.js (`>= 22`, CommonJS), бібліотеках Metarhia (`metaconfiguration`, `metalog`, `metaschema`, `metautil`), нативному `node:http` та мінімалістичному веб-інтерфейсі на чистому JavaScript у темній термінальній темі.

## Основні можливості

- Послідовний обхід списку URL із налаштуванням часу перебування (`dwellSec`) для кожної сторінки, кількості циклів (`loops`) та випадкового відхилення часу (`±jitterPct`).
- Імітація браузерної сесії: передача `User-Agent`, `Accept-Language`, `Referer` попередньої сторінки, обробка редиректів та збереження `Cookie` між запитами (`cookieJar`).
- Аналіз завантажених сторінок: HTTP-статус, час відповіді, розмір відповіді, `<title>`, підрахунок внутрішніх посилань.
- Опційний режим автоматичних переходів за внутрішніми посиланнями (`followLinks`, глибина `1..3`).
- Темний термінальний веб-інтерфейс (`public/`) із живим стрімом подій через Server-Sent Events (SSE), зворотним відліком часу перебування, таблицею відвіданих сторінок, готовими пресетами та експортом результатів у JSON.
- Валідація вхідних параметрів через `metaschema`, декларативна конфігурація через `metaconfiguration`, журналювання через `metalog`, graceful shutdown та контейнеризація у Docker (`node:24-alpine`).

## Ендпоінти

| Метод | Шлях | Призначення |
|---|---|---|
| `GET` | `/` | Веб-інтерфейс (`index.html`, `/style.css`, `/app.js`) |
| `GET` | `/health` | Healthcheck сервісу (`status`, `state`, `uptimeSec`) |
| `GET` | `/api/status` | Поточний стан імітатора, активний крок, статистика та історія переходів |
| `GET` | `/api/presets` | Перелік готових маршрутів |
| `POST` | `/api/start` | Валідація параметрів та запуск імітації (`202`, `400` при невалідному плані, `409` якщо вже запущено) |
| `POST` | `/api/stop` | Негайна зупинка поточної імітації (`AbortController`) |
| `POST` | `/api/clear` | Очищення журналу подій і статистики (у стані `idle`) |
| `GET` | `/api/events` | SSE-потік подій (`snapshot`, `run_started`, `visit_start`, `visit_complete`, `dwell_start`, `dwell_end`, `run_finished`, `log_cleared`) |

### Приклад запиту `POST /api/start`

```json
{
  "routes": [
    { "url": "https://example.com/", "dwellSec": 2 },
    { "url": "https://www.iana.org/domains/reserved", "dwellSec": 3 }
  ],
  "loops": 1,
  "jitterPct": 15,
  "timeoutSec": 10,
  "followLinks": false,
  "maxFollowDepth": 1
}
```

## Запуск

### Docker Compose (рекомендовано)
```bash
docker compose up -d --build
```
Застосунок доступний за адресою `http://localhost:8080/`.

### Локально (Node.js `>= 22`)
```bash
npm ci --omit=dev
npm start
```
Змінні оточення можна задати через `.env` (шаблон у `.env.example`).
