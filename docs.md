# PHOTO WORKFLOW SAAS

## Product & Engineering Documentation

**Document version:** 0.2.0
**Status:** Approved – Release 1 Implementation
**Product type:** Multi-tenant SaaS
**Initial product:** Photo Gallery & Client Photo Selection
**Primary integration:** Google Drive
**Architecture principle:** Modular Monolith, API-first, integration-ready
**Execution environment:** Google Antigravity (Orchestrator + Parallel Specialist Subagents)

---

# 1. DOCUMENT GOVERNANCE

## 1.1. Mục đích

Tài liệu này là Single Source of Truth (SSOT) để Product Owner và hệ thống **Antigravity AI Agents** (Coordinator/Orchestrator cùng các specialist subagents: Architect, Backend, Worker, Frontend, QA) cùng phát triển sản phẩm nhất quán.

Tài liệu phải được cập nhật xuyên suốt vòng đời sản phẩm theo từng Release.

Không được xem đây là một bản specification cố định được viết một lần rồi bỏ đó.

## 1.2. Quy tắc quản lý tài liệu

Mỗi tài liệu có:

- Document ID.
- Version.
- Status.
- Owner.
- Last updated.
- Dependencies.
- Change history.

Các trạng thái:

| Status      | Ý nghĩa           |
| ----------- | ----------------- |
| DRAFT       | Đang xây dựng     |
| REVIEW      | Đang review       |
| APPROVED    | Được phê duyệt    |
| IMPLEMENTED | Đã triển khai     |
| DEPRECATED  | Không còn sử dụng |

## 1.3. Quy tắc thay đổi

Khi có thay đổi:

1. Xác định yêu cầu mới.
2. Phân tích ảnh hưởng đến business và product.
3. Phân tích ảnh hưởng đến architecture.
4. Cập nhật tài liệu liên quan.
5. Review và phê duyệt.
6. Tạo development tasks.
7. Triển khai.
8. Cập nhật trạng thái và version.

Không được tự ý thay đổi business rules hoặc database contract mà không cập nhật tài liệu.

---

# 2. PRODUCT CHARTER

Document ID: DOC-PRODUCT-001

## 2.1. Product Vision

Xây dựng một nền tảng giúp photographer và photography studio quản lý quy trình chia sẻ, duyệt, lựa chọn và giao ảnh cho khách hàng một cách nhanh chóng, chuyên nghiệp.

Sản phẩm không chỉ là một photo gallery.

Định hướng dài hạn là trở thành một Photography Workflow Platform.

## 2.2. Problem Statement

Các photographer thường gặp những vấn đề:

1. Có hàng trăm hoặc hàng nghìn ảnh sau một buổi chụp.
2. Phải tìm cách chia sẻ ảnh cho khách hàng.
3. Khách hàng cần xem và chọn ảnh.
4. Khách hàng thường gửi danh sách ảnh qua tin nhắn.
5. Photographer phải tổng hợp thủ công những ảnh được chọn.
6. Khó quản lý nhiều khách hàng và nhiều album.
7. Khó theo dõi tiến độ duyệt ảnh.
8. Quy trình thiếu chuyên nghiệp khi sử dụng Google Drive thông thường.

## 2.3. Product Objectives

### Business objectives

- Xây dựng SaaS có doanh thu định kỳ.
- Thu hút photographer và studio làm khách hàng trả phí.
- Tạo lợi thế thông qua workflow và tích hợp.
- Có khả năng phục vụ thị trường quốc tế.
- Phát triển từ photo selection sang photography workflow.

### User objectives

- Tạo album nhanh.
- Không phải upload lại ảnh đã có trên Google Drive.
- Khách hàng xem ảnh dễ dàng.
- Khách hàng chọn ảnh thuận tiện trên mobile.
- Photographer nhận được danh sách ảnh chính xác.
- Quản lý nhiều album từ một dashboard.

## 2.4. Product Principles

1. Simple UX, powerful backend.
2. Mobile-first client experience.
3. Performance is a core feature.
4. Integration-first architecture.
5. Privacy and security by default.
6. Avoid vendor lock-in.
7. Modular architecture, incremental delivery.
8. Every feature must have measurable value.

## 2.5. Non-goals ở giai đoạn đầu

Không triển khai trong MVP:

- Full CRM.
- Booking management.
- Contract management.
- Online print store.
- AI image generation.
- Advanced image editing.
- Native mobile application.
- Complex studio accounting.

Các tính năng này có thể được xem xét ở các giai đoạn sau.

---

# 3. TARGET USERS & PERSONAS

Document ID: DOC-BA-001

## 3.1. Primary Persona – Photographer

**Profile:**

- Photographer cá nhân.
- Có khoảng 100–2.000 ảnh mỗi buổi chụp.
- Sử dụng Google Drive.
- Gửi ảnh cho khách hàng để chọn.
- Không muốn cài thêm phần mềm phức tạp.

**Goals:**

- Tạo gallery nhanh.
- Gửi link cho khách.
- Nhận danh sách ảnh được chọn.

**Pain points:**

- Quản lý ảnh thủ công.
- Khách chọn ảnh qua chat.
- Không biết khách đã chọn đủ ảnh hay chưa.

## 3.2. Secondary Persona – Studio Owner

**Profile:**

- Quản lý nhiều photographer.
- Có nhiều album đồng thời.
- Có nhiều khách hàng.
- Cần quản lý workflow.

**Goals:**

- Quản lý toàn bộ album.
- Theo dõi tiến độ.
- Phân quyền nhân viên.
- Branding cho studio.

## 3.3. Client Persona

**Profile:**

- Khách hàng được gửi link album.
- Có thể sử dụng điện thoại hoặc desktop.
- Không nhất thiết có tài khoản.

**Goals:**

- Mở link nhanh.
- Xem ảnh chất lượng tốt.
- Chọn ảnh.
- Gửi lựa chọn.

**UX principle:**

Client không được bắt buộc đăng ký tài khoản để thực hiện workflow chọn ảnh cơ bản.

---

# 4. PRODUCT SCOPE & RELEASE STRATEGY

Document ID: DOC-PRODUCT-002

Sản phẩm được chia thành các release độc lập.

## Release 1 – Core Gallery

Mục tiêu: Có thể tạo album từ Google Drive và chia sẻ cho khách.

Features:

- Authentication.
- Workspace cơ bản.
- Create album.
- Google Drive import.
- Photo metadata.
- Image proxy.
- Photo gallery.
- Public/private album access.

Success criteria:

- Tạo được album.
- Import đúng danh sách ảnh.
- Ảnh hiển thị ổn định.
- Khách mở được album bằng link.

## Release 2 – Client Selection

Mục tiêu: Hoàn thiện quy trình khách chọn ảnh.

Features:

- Favorite.
- Unfavorite.
- Comments.
- Selection session.
- Submit selection.
- Export selected photos.

Success criteria:

- Khách có thể chọn ảnh.
- Photographer nhận được danh sách chính xác.
- Dữ liệu không bị mất khi reload.

## Release 3 – Studio Management

Mục tiêu: Hỗ trợ sử dụng thường xuyên và nhiều album.

Features:

- Album dashboard.
- Album status.
- Album password.
- Expiration date.
- Branding.
- Client information.
- Usage statistics.

## Release 4 – Monetization

Mục tiêu: Chuyển sản phẩm thành SaaS thương mại.

Features:

- Subscription plans.
- Payment.
- Usage quota.
- Billing history.
- Plan restrictions.
- Upgrade/downgrade.

Quota policy currently implemented:

| Plan   | Albums    | Photos per album | Total photos |
| ------ | --------- | ---------------- | ------------ |
| Free   | 5         | Unlimited        | Unlimited    |
| Pro    | Unlimited | Unlimited        | Unlimited    |
| Studio | Unlimited | Unlimited        | Unlimited    |

`-1` in the plan fields means unlimited. Import performance and Google Drive
availability may still constrain how quickly a large album becomes ready; they
are not product photo-count quotas. Keep this table aligned with
`apps/api/src/billing/billing.service.ts` and seed existing plan rows when the
policy changes.

## Release 5 – Advanced Workflow

Features:

- Team members.
- Multiple reviewers.
- Approval workflow.
- Advanced comments.
- Revision management.
- Notifications.
- Custom domains.

## Release 6 – AI & Ecosystem

Features:

- Face detection.
- Similar photo detection.
- AI culling.
- Face search.
- Lightroom integration.
- Dropbox integration.
- Advanced analytics.

Mỗi release phải được đánh giá độc lập trước khi chuyển sang release tiếp theo.

---

# 5. SYSTEM ACTORS & PERMISSIONS

Document ID: DOC-BA-002

## 5.1. Actors

| Actor            | Description                |
| ---------------- | -------------------------- |
| Guest            | Người truy cập gallery     |
| Client           | Người được mời chọn ảnh    |
| Photographer     | Người tạo và quản lý album |
| Workspace Owner  | Chủ sở hữu studio          |
| Workspace Member | Nhân viên studio           |
| System Admin     | Quản trị hệ thống          |

## 5.2. Permission principles

- Workspace Owner quản lý workspace.
- Photographer chỉ truy cập dữ liệu được cấp quyền.
- Client chỉ truy cập album được chia sẻ.
- Guest không có quyền quản lý album.
- System Admin có quyền quản trị hệ thống theo chính sách bảo mật.

Không được kiểm tra quyền chỉ bằng cách ẩn nút ở frontend.

Tất cả thao tác nhạy cảm phải được kiểm tra ở backend.

---

# 6. CORE BUSINESS WORKFLOW

Document ID: DOC-FLOW-001

## 6.1. Create Album Workflow

### Objective

Cho phép photographer tạo album từ một Google Drive folder.

### Input

- Album name.
- Google Drive folder URL.
- Workspace ID.
- Authenticated user.

### Process

1. User đăng nhập.
2. User chọn Create Album.
3. User nhập album name.
4. User nhập Google Drive folder URL.
5. Frontend gửi request đến backend.
6. Backend validate input.
7. Backend xác định Drive folder ID.
8. Backend kiểm tra khả năng truy cập.
9. Backend tạo album ở trạng thái IMPORTING.
10. Backend khởi tạo import job.
11. Worker lấy danh sách ảnh.
12. Worker lưu metadata.
13. Worker cập nhật tiến độ.
14. Khi hoàn thành, album chuyển sang READY.
15. User có thể mở album.

### Output

- Album ID.
- Album name.
- Import status.
- Total photos.
- Error information nếu có.
- Album URL.

### Business Rules

- Album name bắt buộc.
- Drive URL bắt buộc.
- Chỉ chấp nhận folder hợp lệ.
- Không import file không phải ảnh ở MVP.
- Không lưu access token trong frontend.
- Không được tạo album trùng do retry request.
- Album import thất bại phải có khả năng retry.

### Acceptance Criteria

AC-001: Không thể tạo album nếu thiếu tên.

AC-002: Không thể tạo album nếu URL không hợp lệ.

AC-003: Khi bắt đầu import, user nhìn thấy trạng thái loading.

AC-004: User nhìn thấy số lượng ảnh được phát hiện.

AC-005: Không được tạo duplicate photo khi import lại.

AC-006: User có thể mở album khi trạng thái READY.

AC-007: Nếu import thất bại, hệ thống hiển thị lý do và cho phép retry.

AC-008: Request bị gửi lặp không được tạo nhiều album.

## 6.2. Gallery Viewing Workflow

### Objective

Cho phép client xem ảnh với tốc độ nhanh.

### Input

- Public album token hoặc authorized album access.
- Photo metadata.
- Image variant.

### Process

1. Client mở album URL.
2. Backend kiểm tra album access.
3. Backend trả về album metadata.
4. Frontend hiển thị gallery shell.
5. Frontend lấy danh sách ảnh theo pagination.
6. Frontend yêu cầu image proxy.
7. Image service lấy ảnh từ cache hoặc source.
8. CDN trả ảnh cho client.
9. Frontend lazy-load các ảnh tiếp theo.

### Output

- Album information.
- Paginated photos.
- Thumbnail URLs.
- Preview URLs.

### Acceptance Criteria

AC-009: Gallery không tải toàn bộ ảnh gốc cùng lúc.

AC-010: Ảnh chỉ được tải khi cần thiết.

AC-011: URL ảnh phải đi qua hệ thống phân phối ảnh của sản phẩm.

AC-012: Client không cần tài khoản để xem album được chia sẻ hợp lệ.

AC-013: Album private không được truy cập nếu thiếu quyền.

## 6.3. Client Selection Workflow

### Objective

Cho phép client chọn ảnh và gửi kết quả cho photographer.

### Input

- Album ID.
- Client access token.
- Photo IDs.
- Selection action.

### Process

1. Client mở gallery.
2. Client nhấn favorite.
3. Frontend gửi selection request.
4. Backend xác minh album access.
5. Backend lưu selection.
6. Frontend cập nhật UI.
7. Client có thể thay đổi lựa chọn.
8. Client nhấn Submit.
9. Backend xác nhận selection.
10. Photographer nhận được kết quả.

### Output

- Selected photo IDs.
- Total selected photos.
- Selection status.
- Submitted timestamp.

### Business Rules

- Một photo chỉ có một trạng thái selection trong một selection session.
- Client có thể bỏ chọn trước khi submit.
- Sau khi submit, selection phải có trạng thái rõ ràng.
- Mọi thay đổi quan trọng cần được lưu.
- Không được mất selection khi reload.
- Không cho phép client truy cập album khác thông qua thay đổi ID.

### Acceptance Criteria

AC-014: Client có thể favorite/unfavorite.

AC-015: Selection được lưu phía server.

AC-016: Reload trang không làm mất selection.

AC-017: Client có thể submit selection.

AC-018: Photographer xem được danh sách ảnh được chọn.

AC-019: Có thể export danh sách ảnh.

---

# 7. DOMAIN MODEL

Document ID: DOC-ARCH-001

## 7.1. Core Entities

### User

- id
- email
- name
- avatar_url
- status
- created_at
- updated_at

### Workspace

- id
- name
- slug
- owner_id
- status
- created_at
- updated_at

### WorkspaceMember

- id
- workspace_id
- user_id
- role
- created_at

### Integration

- id
- workspace_id
- provider
- credentials_reference
- status
- metadata
- created_at
- updated_at

### Album

- id
- workspace_id
- name
- slug
- source_provider
- source_folder_id
- status
- total_photos
- public_token_hash
- password_hash
- expires_at
- created_by
- created_at
- updated_at

### Photo

- id
- album_id
- source_file_id
- source_provider
- filename
- mime_type
- file_size
- width
- height
- checksum
- source_metadata
- created_at
- updated_at

### SelectionSession

- id
- album_id
- client_name
- client_email
- status
- submitted_at
- created_at
- updated_at

### Selection

- id
- session_id
- photo_id
- status
- created_at
- updated_at

### Comment

- id
- album_id
- photo_id
- session_id
- author_type
- author_id
- content
- created_at
- updated_at

### ImportJob

- id
- album_id
- provider
- status
- total_files
- processed_files
- failed_files
- error_details
- started_at
- completed_at

## 7.2. Domain Rules

- Mọi album phải thuộc một workspace.
- Photo phải thuộc một album.
- Selection phải tham chiếu đến một photo hợp lệ trong album.
- Integration thuộc workspace.
- Một user có thể thuộc nhiều workspace.
- Mọi dữ liệu tenant phải được phân tách.
- Xóa album phải xử lý các dữ liệu phụ thuộc theo chính sách retention.
- Không lưu dữ liệu nhạy cảm trực tiếp trong metadata không được bảo vệ.

Đây là logical domain model. Database migration cụ thể sẽ được thiết kế và review ở bước Database Design.

---

# 8. TECHNICAL ARCHITECTURE

Document ID: DOC-ARCH-002

## 8.1. Architecture Decision

Định hướng ban đầu: Modular Monolith.

Không bắt đầu bằng microservices.

Lý do:

- Team nhỏ.
- Tốc độ phát triển quan trọng.
- Domain chưa ổn định hoàn toàn.
- Dễ deploy và debug.
- Có thể tách module thành service riêng khi có nhu cầu thực tế.

## 8.2. Technology Stack

### Monorepo & Tooling

- `pnpm` workspaces (`apps/*`, `packages/*`).
- TypeScript (strict mode) xuyên suốt frontend, backend, worker và shared packages.

### Frontend (`apps/web`)

- Next.js (App Router).
- TypeScript.
- Tailwind CSS.
- Framer Motion.
- Lucide Icons.

### Backend (`apps/api`) & Worker (`apps/worker`)

- NestJS + Fastify adapter (`apps/api`).
- TypeScript.
- Prisma ORM (PostgreSQL schema, migrations, type-safe client).
- JWT Authentication (stateless access tokens + password hashing với `bcryptjs`/`argon2`, tương thích mở rộng sang Supabase Auth).

### Database & Queue

- PostgreSQL 16.
- Redis 7 + BullMQ (background import jobs, retry & idempotency).

### Image Processing & Infrastructure

- `sharp` (resize & format conversion cho `thumbnail`, `grid`, `preview`).
- Local/S3-compatible object cache (`IMAGE_CACHE_DIR`) + HTTP `Cache-Control` / `ETag`.
- Optional Cloudflare Worker reverse proxy for `/api/v1/images/*`; production
  route prepared at `https://photovl.ghiendrama.xyz` with fixed API origin
  `https://apiphotopi.ghiendrama.xyz`. Set `NEXT_PUBLIC_IMAGE_PROXY_URL` in
  production; leave it empty for direct API delivery/local development.
- Public, unpassworded image variants use a 30-day shared-cache TTL. Authenticated
  private and password-protected variants use `private` cache policy and must
  not enter a shared cache. Forward image auth query parameters unchanged and
  preserve them in the CDN cache key.
- Worker implementation: `apps/image-proxy-worker/`; deployment and custom-domain
  steps: `apps/image-proxy-worker/README.md`.
- Docker & `docker-compose.yml` cho local development (PostgreSQL, Redis).
- Cloudflare/CDN ở môi trường production when configured.

### External integrations

- Google Drive API v3 (`GoogleDriveStorageProvider` hỗ trợ public folder URL / API Key / OAuth2).
- `MockStorageProvider` cho local dev & automated testing khi không có Google API credentials.
- Payment provider ở giai đoạn monetization (R4).
- Dropbox ở giai đoạn mở rộng (R6).

## 8.3. Proposed Modules

```text
apps/
  web/
  api/
  worker/

packages/
  shared/
  contracts/
  config/

```

Backend modules:

```text
auth/
users/
workspaces/
members/
integrations/
albums/
photos/
gallery/
selections/
comments/
imports/
image-delivery/
billing/
notifications/
```

Mỗi module quản lý domain và business logic của mình.

Không để controller trực tiếp truy vấn hoặc thao tác tùy tiện vào database của module khác.

## 8.4. Integration Abstraction

Không thiết kế Photo entity phụ thuộc riêng vào Google Drive.

Định nghĩa provider contract:

```typescript
interface StorageProvider {
  validateSource(input: unknown): Promise<void>;

  listFiles(
    sourceId: string,
    cursor?: string,
  ): Promise<{
    items: StorageFile[];
    nextCursor?: string;
  }>;

  getFileMetadata(fileId: string): Promise<StorageFile>;

  getFileStream(fileId: string): Promise<Readable>;
}
```

Google Drive triển khai contract này đầu tiên.

Dropbox có thể triển khai sau mà không cần thay đổi toàn bộ album domain.

## 8.5. Image Delivery Architecture

Image delivery là một domain riêng.

Luồng:

1. Client yêu cầu photo variant.
2. Backend kiểm tra album access.
3. Image delivery kiểm tra cache.
4. Nếu cache hit, trả cached image.
5. Nếu cache miss, lấy source image.
6. Xử lý resize/format nếu cần.
7. Lưu cache.
8. Trả image response.

Các image variants:

- thumbnail.
- grid.
- preview.
- original.

Không mặc định mọi ảnh đều cần tải original.

Image URL phải có chiến lược authorization và expiration phù hợp với mức độ bảo mật của album.

### Optional Cloudflare edge proxy

When enabled, the browser requests the compact
`/api/v1/images?id=<photoId>&w=1600&rj=1&v=<photoVersion>` URL from the
configured image-proxy origin. Widths are allowlisted (300, 600, 1600); the
Worker validates either this query form or the legacy
`/api/v1/images/:photoId/:variant` path and
variant, forwards to a fixed `API_ORIGIN`, and streams the API response and its
cache headers. Workers Cache is enabled in Wrangler. It does not accept
arbitrary destination URLs or strip query parameters. The first public request
miss goes through API authorization and image processing (or the API's local
image cache); a later edge hit returns from Cloudflare without invoking the
Worker or API.

Cache policy:

- Public album without a password: `public, max-age=2592000, s-maxage=2592000,
immutable` (30 days).
- Private or password-protected album: `private, max-age=3600`; never shared at
  the CDN. Password unlock tokens are time-limited and user-specific.
- Confirm deployed edge behavior by checking `CF-Cache-Status: MISS` on the
  first request and `CF-Cache-Status: HIT` on a repeat request with the same URL.
- Keep album credentials in the cache key. Do not configure a custom cache key
  that removes `token`, `unlockToken`, or `auth`.
- Dashboard grid cards show the `thumbnail` variant immediately, then upgrade to
  the 600px `grid` variant (matching PhotoPik's grid width). For Google Drive sources,
  new imports retain Drive's short-lived `thumbnailLink` in source metadata.
  The API fetches that link server-side and caches the resized result locally;
  it refreshes expired links and the browser never receives the temporary Google
  URL. Drive's generated placeholder may be 220px; it is only a quick first
  paint. If Drive has no generated thumbnail, the API falls back to the original
  file. Lightbox shows the thumbnail immediately while the 1600px `preview`
  variant loads, then replaces it when ready.

The proxy is opt-in and is not considered deployed until a real Worker route and
proxy hostname are configured, `NEXT_PUBLIC_IMAGE_PROXY_URL` is set in the web
deployment, and browser requests show Cloudflare cache headers on repeat loads.

---

# 9. NON-FUNCTIONAL REQUIREMENTS

Document ID: DOC-BA-003

## 9.1. Performance

Mục tiêu ban đầu:

| Metric                       | Target                        |
| ---------------------------- | ----------------------------- |
| Initial gallery render       | < 2 seconds                   |
| Import metadata 600 photos   | < 20 seconds mục tiêu         |
| Import metadata 1.000 photos | < 30 seconds mục tiêu         |
| API p95                      | < 500 ms cho API thông thường |
| Image cache hit ratio        | Theo dõi và tối ưu dần        |
| Gallery pagination           | Không tải toàn bộ dữ liệu     |

For browser performance checks, record initial gallery render, time to first
visible thumbnail, loaded image count for the first viewport, image response
status/size, and `CF-Cache-Status` on a repeat request. A gallery that renders
quickly through the API is not evidence that the optional Cloudflare proxy is
active; verify the image hostname and response headers separately.

Các chỉ tiêu import phụ thuộc quota và response của Google Drive. Phải đo trên dữ liệu thực tế trước khi cam kết SLA.

## 9.2. Reliability

- Background jobs phải có retry.
- Job phải idempotent.
- Không xử lý trùng dữ liệu khi retry.
- Có dead-letter/error handling.
- Có structured logging.
- Có health checks.
- Có monitoring.
- Có database backup.

## 9.3. Security

- Authentication.
- Authorization.
- Tenant isolation.
- Secure OAuth token storage.
- Rate limiting.
- Input validation.
- Signed image access khi cần.
- Audit log cho thao tác quan trọng.
- Không expose internal file IDs hoặc secrets không cần thiết.

## 9.4. Privacy

- Client chỉ truy cập dữ liệu được chia sẻ.
- Không dùng ảnh khách hàng để training AI nếu chưa có cơ sở pháp lý và sự đồng ý phù hợp.
- Có chính sách xóa dữ liệu.
- Có chính sách retention.
- Có cơ chế thu hồi quyền truy cập.
- Không public ảnh ngoài ý muốn.

---

# 10. API CONTRACT – INITIAL DRAFT

Document ID: DOC-API-001

API version prefix:

`/api/v1`

## Albums

### Create album

`POST /api/v1/albums`

Input:

```json
{
  "name": "Wedding Album",
  "source": {
    "provider": "google_drive",
    "folderUrl": "https://drive.google.com/drive/folders/..."
  }
}
```

Output:

```json
{
  "id": "album_id",
  "name": "Wedding Album",
  "status": "IMPORTING",
  "totalPhotos": 0,
  "createdAt": "ISO_DATE"
}
```

### Get album

`GET /api/v1/albums/:albumId`

### List album photos

`GET /api/v1/albums/:albumId/photos?cursor=...&limit=50`

### Retry import

`POST /api/v1/albums/:albumId/import/retry`

## Client Gallery

### Get public album

`GET /api/v1/public/albums/:token`

### Get photos

`GET /api/v1/public/albums/:token/photos`

### Select photo

`PUT /api/v1/public/albums/:token/selections/:photoId`

### Remove selection

`DELETE /api/v1/public/albums/:token/selections/:photoId`

### Submit selections

`POST /api/v1/public/albums/:token/selections/submit`

### Export selections

`GET /api/v1/albums/:albumId/selections/export`

Lưu ý: Các quy ước chuẩn hóa cho API v1:

- **Error schema chuẩn:** `{ "statusCode": number, "error": string, "message": string | string[], "details"?: unknown }`
- **Cursor pagination chuẩn:** `{ "items": T[], "nextCursor": string | null }`
- **Idempotency:** `POST /api/v1/albums` hỗ trợ header `Idempotency-Key` (hoặc deduplicate theo `workspaceId + sourceFolderId + idempotencyKey`) để đảm bảo retry không tạo album trùng (AC-008).
- **Authentication:** `Authorization: Bearer <jwt>` cho các endpoint quản trị (`/api/v1/workspaces`, `/api/v1/albums`, ...). Các endpoint `/api/v1/public/albums/:token/*` xác thực bằng `public_token` (hash bằng SHA-256 trước khi đối chiếu DB).

---

# 11. ANTIGRAVITY DEVELOPMENT PROCESS

Document ID: DOC-PROCESS-001

Quy trình phát triển được tối ưu cho **Google Antigravity Multi-Agent Workflow** theo từng Release (R1 -> R6).

## Phase 1 – Specification & Contract Alignment (Coordinator)

- Đọc `docs.md`, xác nhận scope của Release hiện tại (không tự ý thêm/bớt tính năng).
- Chốt Database Schema (`prisma/schema.prisma`) và Shared Contracts (`packages/contracts`) trước khi chia việc cho các agent.

## Phase 2 – Parallel Multi-Agent Implementation

Coordinator điều phối các specialist subagents chạy song song trên các module độc lập:

1. **Database & Shared Contracts Agent:** Thiết lập `packages/contracts`, `packages/shared`, `packages/config`, và `prisma/schema.prisma`.
2. **Backend Core Agent (`apps/api`):** Triển khai `auth`, `users`, `workspaces`, `members`, `albums`, `photos`, `gallery`, `image-delivery`.
3. **Worker & Integrations Agent (`apps/worker` & `integrations`):** Triển khai `StorageProvider` (`GoogleDriveStorageProvider` + `MockStorageProvider`), `imports` queue (BullMQ), idempotent metadata import & retry.
4. **Frontend Web Agent (`apps/web`):** Triển khai Next.js App Router, Dashboard (Auth, Workspace, Create Album, Import Progress), và Public Mobile-first Gallery (Lazy loading, Lightbox, Pagination).

Quy tắc bắt buộc cho mọi agent:

- Không tự ý mở rộng scope ngoài Release đang làm.
- Không bỏ qua input validation và backend authorization.
- Không tạo duplicate abstractions — dùng chung `packages/contracts` và `packages/shared`.
- Không bypass module boundaries.
- Viết unit/integration tests cho business-critical logic.

## Phase 3 – QA & Verification (QA / Verifier Agent)

1. Typecheck & build toàn bộ monorepo (`pnpm build`).
2. Chạy unit & integration tests (backend, worker, storage provider, idempotency, permissions).
3. Kiểm tra Acceptance Criteria (AC-001..AC-013 cho R1, AC-014..AC-019 cho R2, ...).
4. Cập nhật trạng thái trong `docs.md` trước khi chuyển sang Release tiếp theo.

---

# 12. DEFINITION OF READY & DONE

Document ID: DOC-PROCESS-002

## Definition of Ready

Một task chỉ được phép bắt đầu khi:

- Requirement đã rõ.
- Business objective đã xác định.
- Input/output đã xác định.
- Acceptance criteria đã có.
- Dependencies đã xác định.
- Technical approach đã được review.
- Không còn blocker quan trọng.

## Definition of Done

Một task chỉ được xem là hoàn thành khi:

- Implementation đúng yêu cầu.
- Unit/integration tests phù hợp đã pass.
- Error handling đầy đủ.
- Authorization được kiểm tra.
- Không có regression nghiêm trọng.
- Code review hoàn tất.
- API documentation được cập nhật.
- Database migration được kiểm tra nếu có.
- QA acceptance hoàn tất.
- Release notes được cập nhật nếu cần.

---

# 13. INITIAL PRODUCT BACKLOG

Document ID: DOC-BACKLOG-001

Priority:

- P0: Required for MVP.
- P1: Important.
- P2: Future enhancement.

| ID       | Feature                  | Priority | Release |
| -------- | ------------------------ | -------- | ------- |
| AUTH-001 | User authentication      | P0       | R1      |
| WS-001   | Workspace creation       | P0       | R1      |
| INT-001  | Google Drive integration | P0       | R1      |
| ALB-001  | Create album             | P0       | R1      |
| IMP-001  | Import photo metadata    | P0       | R1      |
| IMP-002  | Import progress tracking | P0       | R1      |
| IMG-001  | Image proxy              | P0       | R1      |
| IMG-002  | Image caching            | P0       | R1      |
| GAL-001  | Public gallery           | P0       | R1      |
| GAL-002  | Gallery pagination       | P0       | R1      |
| SEL-001  | Favorite photo           | P0       | R2      |
| SEL-002  | Submit selections        | P0       | R2      |
| SEL-003  | Export selected photos   | P0       | R2      |
| CMT-001  | Photo comments           | P1       | R2      |
| ALB-002  | Album password           | P1       | R3      |
| ALB-003  | Album expiration         | P1       | R3      |
| BILL-001 | Subscription management  | P1       | R4      |
| AI-001   | Duplicate detection      | P2       | R6      |
| AI-002   | Face search              | P2       | R6      |

---

# 14. PRODUCT METRICS

Document ID: DOC-ANALYTICS-001

## Activation

- Number of users creating first album.
- Percentage of imports completed successfully.
- Time from signup to first gallery share.

## Engagement

- Albums created per workspace.
- Photos viewed per album.
- Selection completion rate.
- Returning studio users.

## Retention

- Weekly active workspaces.
- Monthly active workspaces.
- Workspace retention.
- Album creation frequency.

## Revenue

- Free-to-paid conversion.
- Monthly recurring revenue.
- Average revenue per workspace.
- Churn.
- Expansion revenue.

## Quality

- Import failure rate.
- Image delivery error rate.
- Gallery loading performance.
- Selection data loss incidents.
- Support tickets per workspace.

Không chỉ đo lượt đăng ký. Chỉ số quan trọng nhất là khách hàng có sử dụng sản phẩm trong quy trình làm việc thật và tiếp tục trả tiền hay không.

---

# 15. DOCUMENT ROADMAP

Các tài liệu sau sẽ được xây dựng theo từng giai đoạn, không viết tất cả ngay từ đầu.

| Phase | Document              | Output                             |
| ----- | --------------------- | ---------------------------------- |
| 0     | Product Charter       | Vision, scope, principles          |
| 0     | Business Requirements | Personas, workflow, business rules |
| 0     | Product Requirements  | Feature specifications             |
| 1     | User Journey & UX     | User flows, states, wireframes     |
| 1     | Domain Design         | Entities, relationships            |
| 1     | Database Design       | ERD, migrations, indexes           |
| 1     | Architecture Design   | Module boundaries, integration     |
| 1     | API Specification     | Endpoint contracts                 |
| 2     | Technical Tasks       | Developer backlog                  |
| 2     | Test Strategy         | Test plans, test cases             |
| 3     | Deployment Design     | Environments, CI/CD                |
| 3     | Security Design       | Threat model, permissions          |
| 4     | Analytics Design      | Events, metrics                    |
| 4     | Billing Design        | Plans, quotas, subscriptions       |
| 5     | AI Design             | AI use cases, pipelines            |

Tài liệu chỉ được tạo ở mức chi tiết cần thiết cho giai đoạn sắp triển khai. Các giai đoạn xa hơn chỉ giữ định hướng và assumptions.

---

# 16. CHANGE MANAGEMENT

Khi có thay đổi ảnh hưởng đến sản phẩm:

1. Tạo Change Request.
2. Ghi rõ lý do.
3. Xác định tài liệu bị ảnh hưởng.
4. Đánh giá impact.
5. Đánh giá backward compatibility.
6. Review.
7. Approve.
8. Update documentation.
9. Update backlog.
10. Implement.

Mọi quyết định kiến trúc quan trọng phải có Architecture Decision Record (ADR).

Ví dụ:

- ADR-001: Modular Monolith.
- ADR-002: Google Drive as initial storage provider.
- ADR-003: Image delivery abstraction.
- ADR-004: Public album access model.
- ADR-005: Background import processing.

---

# 17. CURRENT PROJECT STATUS

**Current phase:** Release 1–5 Implemented (Core Gallery, Client Selection, Google Drive OAuth2, Studio Management, Monetization, Advanced Workflow).

**Approved direction & ADRs:**

- **ADR-001:** Modular Monolith (`apps/web`, `apps/api`, `apps/worker`, `packages/*` với `pnpm` workspaces).
- **ADR-002:** Google Drive API v3 là storage provider đầu tiên (`StorageProvider` interface + OAuth2 `integrations`), kèm `MockStorageProvider` cho dev/test không cần credentials.
- **ADR-003:** Image delivery abstraction qua `sharp` + local/object cache (`thumbnail`, `grid`, `preview`, `original`).
- **ADR-004:** Public album access dùng `public_token` (lưu `public_token_hash` SHA-256 trong DB); private album bắt buộc authenticated workspace member; hỗ trợ password & expiration (R3).
- **ADR-005:** Background import processing qua Redis + BullMQ (`IMPORTING` -> `READY` / `FAILED` với retry và idempotency).
- **ADR-006:** PostgreSQL + Prisma ORM; JWT Authentication cho photographer/studio users.
- **ADR-007:** Monetization với Subscription Plans, Usage Quota middleware & Stripe webhook (R4).
- **ADR-008:** Advanced Workflow (R5): Team members với roles (OWNER/ADMIN/MEMBER/REVIEWER), invitation flow, approval workflow (AlbumReviewer + ApprovalHistory), revision management, in-app Notifications, Custom Domains với DNS TXT verification.
- **ADR-009:** Image delivery may use an optional Cloudflare Worker reverse proxy with a fixed API origin; public images are edge-cacheable for 30 days and private/password-protected images remain private. Worker code exists, but deployment/domain configuration is environment-specific.

**Release 5 – Advanced Workflow (Implemented):**

- `MembersModule`: Team members (list/invite/remove/update-role), Invitations (pending/accept/revoke), Custom Domains (set/verify/delete with `photopi-verify-<hex>` DNS TXT token).
- `NotificationsModule`: In-app notifications (list, mark-read, mark-all-read, delete) với `NotificationListResponse` gồm `unreadCount`.
- `ApprovalModule`: Multiple reviewers per album, approval workflow (PENDING → IN_REVIEW → APPROVED/CHANGES_REQUESTED), revision management (tạo revision reset reviewer statuses), ApprovalHistory log.
- `Advanced Comments`: Threaded replies (`parentId`), resolve/unresolve (`resolved`, `resolvedBy`, `resolvedAt`).
- `apps/web`: Trang `/dashboard/team` (quản lý members, invitations, custom domain), `/dashboard/notifications` (bell icon với unread badge, filter, mark-all-read).

**Next milestone:** Configure/deploy the optional image proxy and measure first-view/repeat-view gallery performance in a real browser; continue E2E validation and production preparation before Release 6 (AI & Ecosystem).
