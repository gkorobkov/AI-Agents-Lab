# 🌐 Практика: Предустановка Qdrant и Proxy

**AI Agents Lab — RAG (Retrieval-Augmented Generation)**

Для практики требуется векторная база данных Qdrant для хранения эмбеддингов и семантического поиска. Выберите один из двух вариантов установки.

- [Лабораторные работы](https://ai-agents-lab.gkorobkov.ru/?page=labs)
- [AI Agents Lab — GitHub](https://github.com/gkorobkov/AI-Agents-Lab)
- [Infrastructure — GitHub](https://github.com/gkorobkov/Infrastructure)

| Параметр | Qdrant Cloud | Qdrant Local |
|---|---|---|
| Размещение | Облако | Компьютер пользователя |
| Стоимость | Бесплатный тариф при доступности | Бесплатно |
| Регистрация | Да | Нет |
| Docker | Не нужен | Нужен |
| API Key | Нужен | По умолчанию нет |
| URL | HTTPS | HTTP |
| Облачный n8n | Доступен напрямую | Требует отдельной настройки |

Для облачного n8n рекомендуется Qdrant Cloud, для локального n8n можно выбрать Qdrant Local.

## 1. Вариант 1 — Qdrant Cloud

### 1.1. Регистрация и создание кластера

1. Откройте [cloud.qdrant.io](https://cloud.qdrant.io/).
2. Зарегистрируйтесь через электронную почту, Google или GitHub.
3. В разделе Clusters выберите **Create a Free Cluster**.
4. Укажите имя `ai-agents-lab`, доступного провайдера и регион.
5. Нажмите **Create Free Cluster** и дождитесь готовности кластера.
6. Сохраните Database API Key, выданный при создании. Для лабораторной работы нужны права чтения и записи. При необходимости создайте ключ в разделе API Keys кластера.
7. В информации о кластере скопируйте **Cluster Endpoint** целиком, включая порт, если он указан.

### 1.2. Параметры подключения

```text
QDRANT_URL=https://YOUR_CLUSTER.cloud.qdrant.io
QDRANT_API_KEY=YOUR_API_KEY
```

Это примеры: замените их своими значениями. Не публикуйте ключ в GitHub, презентациях, скриншотах и общих workflow.

### 1.3. Проверка REST API

Выполните в терминале (Windows PowerShell: используйте `curl.exe` вместо `curl`):

```bash
curl -H "api-key: YOUR_API_KEY" "https://YOUR_CLUSTER.cloud.qdrant.io/collections"
```

Подставьте точный Cluster Endpoint. Пример ответа пустой базы:

```json
{"result":{"collections":[]},"status":"ok","time":0.0001}
```

### 1.4. Dashboard

Откройте Dashboard из личного кабинета кластера или добавьте `/dashboard` к его URL. В интерфейсе можно управлять коллекциями, смотреть точки, векторы и метаданные, выполнять REST-запросы.

[Официальная инструкция Qdrant Cloud](https://qdrant.tech/documentation/cloud-quickstart/)

## 2. Вариант 2 — Qdrant Local через Docker

### 2.1. Установка Docker

Если Docker уже установлен и работает, переходите к проверке.

**Windows 10/11 (поддерживаемые версии)**

1. Откройте PowerShell от имени администратора.
2. Выполните `wsl --install`, при необходимости перезагрузите компьютер, затем выполните `wsl --update`.
3. Скачайте [Docker Desktop for Windows](https://docs.docker.com/desktop/setup/install/windows-install/) для архитектуры вашего компьютера.
4. Запустите установщик, выберите WSL 2 backend и запустите Docker Desktop.
5. Дождитесь готовности Docker Engine. При проблемах проверьте аппаратную виртуализацию в BIOS/UEFI.

**macOS**

1. Скачайте [Docker Desktop for Mac](https://docs.docker.com/desktop/setup/install/mac-install/) для Apple Silicon (серия M) или Intel.
2. Откройте DMG, перенесите Docker в Applications и запустите приложение.

**Linux (Ubuntu)**

Простой учебный вариант — пакет из репозитория Ubuntu:

```bash
sudo apt update
sudo apt install -y docker.io
sudo systemctl enable --now docker
```

Для запуска без sudo на доверенном учебном компьютере:

```bash
sudo usermod -aG docker $USER
```

Выйдите из системы и войдите снова. Группа docker предоставляет расширенные системные привилегии. Альтернатива: [официальный репозиторий Docker Engine](https://docs.docker.com/engine/install/ubuntu/).

### 2.2. Проверка Docker

```bash
docker --version
docker run hello-world
```

Ожидается сообщение `Hello from Docker!`.

### 2.3. Загрузка и запуск Qdrant

Команды одинаковы для Windows, macOS и Linux:

```bash
docker pull qdrant/qdrant
docker run -d --name qdrant --restart unless-stopped -p 127.0.0.1:6333:6333 -p 127.0.0.1:6334:6334 -v qdrant_storage:/qdrant/storage qdrant/qdrant
```

| Параметр | Назначение |
|---|---|
| `-d` | Фоновый запуск |
| `--name qdrant` | Имя контейнера |
| `--restart unless-stopped` | Автоматический перезапуск |
| `6333` | REST API и Dashboard |
| `6334` | gRPC API |
| `127.0.0.1` | Доступ с хоста только через loopback |
| `qdrant_storage:/qdrant/storage` | Docker Volume для постоянного хранения |

Данные сохраняются при удалении контейнера, если сам volume не удалён. Локальная установка без аутентификации подходит только для доверенной учебной среды. Не публикуйте её в интернете.

### 2.4. Проверка

```bash
docker ps
curl http://localhost:6333/collections
```

В PowerShell используйте `curl.exe`.

- [REST API](http://localhost:6333)
- [Dashboard](http://localhost:6333/dashboard)
- [Список коллекций](http://localhost:6333/collections)

### 2.5. Управление контейнером

| Действие | Команда |
|---|---|
| Запуск | `docker start qdrant` |
| Остановка | `docker stop qdrant` |
| Перезапуск | `docker restart qdrant` |
| Логи | `docker logs qdrant` |
| Логи онлайн | `docker logs -f qdrant` |
| Статус | `docker ps -a` |
| Удаление контейнера | `docker rm -f qdrant` |

Параметры подключения:

```text
QDRANT_URL=http://localhost:6333
QDRANT_API_KEY=
```

[Официальная инструкция Qdrant Local](https://qdrant.tech/documentation/quickstart/)

## 3. Universal HTTP Proxy

### 3.1. Назначение

При обращении к Qdrant Cloud из браузера возможны ограничения CORS. Локальный Universal HTTP Proxy передаёт запросы к публичным внешним HTTP(S) API:

```mermaid
flowchart LR
    A[AI Agents Lab / Browser] --> B[Local Proxy :8080]
    B --> C[Qdrant Cloud REST API]
```

Proxy не требует Docker, регистрации или собственного API Key. Он проверяет Node.js и при необходимости предлагает локальную установку. Не сохраняет ключи и тела запросов. При этом сайт, в который вводится API Key, имеет доступ к этому ключу: используйте только доверенный интерфейс.

### 3.2. Скачать Infrastructure

**ZIP:** откройте [Infrastructure](https://github.com/gkorobkov/Infrastructure), нажмите Code → Download ZIP и распакуйте архив. [Прямая ссылка на ZIP](https://github.com/gkorobkov/Infrastructure/archive/refs/heads/main.zip).

**Git:**

```bash
git clone https://github.com/gkorobkov/Infrastructure.git
cd Infrastructure
```

Скачивайте весь репозиторий, не отдельный скрипт.

### 3.3. Запуск

Выполните из корневой папки Infrastructure. Параметр `--allow-origin` разрешает запросы с сайта курса.

Windows (PowerShell):

```powershell
.\proxy\proxy-start-win.cmd --allow-origin https://ai-agents-lab.gkorobkov.ru
```

macOS:

```bash
sh proxy/proxy-start-mac.command --allow-origin https://ai-agents-lab.gkorobkov.ru
```

Linux:

```bash
sh proxy/proxy-start-unix.sh --allow-origin https://ai-agents-lab.gkorobkov.ru
```

При первом запуске скрипт проверяет Node.js 22+. Если его нет, предлагает скачать локальную версию Node.js с проверкой SHA-256. Нажмите Enter для согласия. Для автоматической установки на macOS требуется macOS 13.5+; на более старых системах нужен совместимый Node.js 22+ или обновление ОС.

По умолчанию Proxy запускается на `http://localhost:8080`. Если порт занят, возможен другой порт: используйте URL из консоли. Не закрывайте терминал во время работы. Для остановки нажмите Ctrl+C.

### 3.4. Проверка Proxy

Откройте [http://localhost:8080/health](http://localhost:8080/health). Пример ответа:

```json
{"status":"ok","service":"universal-http-proxy","version":"1.0.0"}
```

Проверка запроса к Qdrant Cloud (в PowerShell — `curl.exe`):

```bash
curl -i "http://localhost:8080/proxy" -H "Origin: https://ai-agents-lab.gkorobkov.ru" -H "X-Proxy-Target-URL: https://YOUR_CLUSTER.cloud.qdrant.io/collections" -H "api-key: YOUR_API_KEY"
```

Подставьте свой URL, ключ и фактический порт прокси. Заголовок Origin должен соответствовать разрешённому источнику. Прокси возвращает статус и тело ответа Qdrant.

### 3.5. Когда использовать Proxy

| Сценарий | Proxy |
|---|---|
| Браузер → Qdrant Cloud, прямой запрос работает | OFF |
| Браузер → Qdrant Cloud, ошибка CORS | ON |
| Браузер → Qdrant Local | OFF |
| n8n → Qdrant | Не нужен для CORS |

**Важно:** Proxy блокирует localhost и приватные IP-адреса в качестве целей запросов. Не используйте его для локального Qdrant. Браузер может запросить разрешение на доступ к локальной сети; разрешайте его только доверенному сайту. HTTP localhost поддерживается не во всех браузерных конфигурациях. Proxy не является туннелем и не предоставляет облачному n8n доступ к локальному Qdrant.

[Документация Proxy](https://github.com/gkorobkov/Infrastructure/blob/main/proxy/proxy-readme.md)

## 4. Подключение к n8n

Используйте ноду **Qdrant Vector Store**. Создайте Qdrant credentials с URL и API Key. Для локальной базы без аутентификации ключ не нужен; если конкретная версия n8n требует заполнить поле, настройте локальную аутентификацию или используйте совместимый вариант подключения.

| Параметр | Cloud | Local |
|---|---|---|
| Qdrant URL | Cluster Endpoint | `http://localhost:6333` |
| API Key | Database API Key | Не нужен по умолчанию |
| Collection Name | `course_docs` (пример) | `course_docs` (пример) |

Размерность векторов коллекции должна соответствовать выбранной модели эмбеддингов. Не смешивайте эмбеддинги разных моделей в одной коллекции.

Если n8n работает в Docker, localhost внутри n8n — это сам контейнер n8n. Подключите оба контейнера к одной Docker-сети:

```bash
docker network create ai-agents-lab
docker network connect ai-agents-lab qdrant
docker network connect ai-agents-lab n8n
```

Замените `n8n` фактическим именем контейнера. Если сеть уже существует, пропустите её создание. Используйте URL `http://qdrant:6333`.

Для облачного n8n рекомендуется облачный Qdrant.

## 5. Типовые проблемы

| Проблема | Решение |
|---|---|
| Docker daemon недоступен | Запустите Docker Desktop или Docker Engine |
| Имя qdrant уже занято | Проверьте `docker ps -a`, запустите существующий контейнер |
| Порт 6333 занят | Освободите порт или используйте другой внешний порт, например 6335 |
| HTTP 401/403 | Проверьте ключ кластера и его права |
| CORS | Для публичного API запустите Proxy с разрешённым origin |
| Proxy недоступен | Проверьте `/health` и порт в консоли |
| Proxy блокирует адрес | Для локального Qdrant используйте прямой запрос |
| n8n не видит localhost | Используйте общую Docker-сеть либо Qdrant Cloud |
| Ошибка размерности | Сверьте размерность коллекции и модели эмбеддингов |

## 6. Чек-лист готовности

- [ ] Выбран Qdrant Cloud или Qdrant Local.
- [ ] База данных запущена.
- [ ] URL и, при необходимости, API Key получены.
- [ ] REST API возвращает список коллекций.
- [ ] Dashboard открывается.
- [ ] При необходимости Proxy запущен и `/health` отвечает.
- [ ] Подключение из n8n проверено.
