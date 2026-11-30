'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  Building2,
  Check,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  FolderOpen,
  Images,
  Loader2,
  Receipt,
  Sparkles,
  X,
  AlertTriangle,
} from 'lucide-react';
import {
  api,
  ApiClientError,
  clearToken,
  getErrorMessage,
  getSavedWorkspaceId,
  getToken,
  setSavedWorkspaceId,
  type AuthUserDto,
  type BillingOverviewDto,
  type PlanDto,
  type WorkspaceDto,
} from '@/lib/api';
import { StudioNavbar } from '@/components/StudioNavbar';

function formatMoney(cents: number, currency = 'usd'): string {
  return new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: currency.toUpperCase(),
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
  }).format(cents / 100);
}

function formatDate(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('vi-VN', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(
    units.length - 1,
    Math.floor(Math.log(bytes) / Math.log(1024)),
  );
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

function subscriptionStatusLabel(status: string): string {
  const labels: Record<string, string> = {
    ACTIVE: 'Đang hoạt động',
    PAST_DUE: 'Quá hạn thanh toán',
    CANCELED: 'Đã hủy',
    CANCELLED: 'Đã hủy',
    INCOMPLETE: 'Chưa hoàn tất',
    TRIALING: 'Đang dùng thử',
  };
  return labels[status] || status;
}

function invoiceStatusLabel(status: string): string {
  const labels: Record<string, string> = {
    paid: 'Đã thanh toán',
    failed: 'Thất bại',
    pending: 'Đang chờ',
    open: 'Chưa thanh toán',
  };
  return labels[status.toLowerCase()] || status;
}

function planDisplayName(plan: PlanDto): string {
  const names: Record<string, string> = {
    free: 'Miễn phí',
    pro: 'Chuyên nghiệp',
    studio: 'Studio',
  };
  return names[plan.code] || plan.name;
}

function planDisplayDescription(plan: PlanDto): string {
  const descriptions: Record<string, string> = {
    free: 'Dành cho nhiếp ảnh gia mới bắt đầu xây dựng thư viện ảnh khách hàng.',
    pro: 'Dành cho nhiếp ảnh gia hoạt động thường xuyên và phục vụ nhiều khách hàng.',
    studio: 'Quy trình xử lý khối lượng lớn dành cho studio và đội nhóm.',
  };
  return descriptions[plan.code] || plan.description || '';
}

function planDisplayFeatures(plan: PlanDto): string[] {
  const features: Record<string, string[]> = {
    free: [
      'Tối đa 5 album',
      'Không giới hạn ảnh',
      'Khách hàng chọn ảnh và bình luận',
    ],
    pro: [
      'Không giới hạn album',
      'Không giới hạn ảnh',
      'Tùy chỉnh nhận diện studio',
      'Liên kết có mật khẩu và ngày hết hạn',
    ],
    studio: [
      'Không giới hạn album',
      'Không giới hạn ảnh',
      'Tùy chỉnh nhận diện studio',
      'Ưu tiên xử lý nhập ảnh',
    ],
  };
  return features[plan.code] || plan.features;
}

function billingDescriptionLabel(
  description: string | null,
  type: string,
): string {
  if (!description) return type;
  const switchPlan = description.match(/^Switched to (.+) plan$/);
  if (switchPlan) return `Đã chuyển sang gói ${switchPlan[1]}`;
  const upgraded = description.match(
    /^Upgraded to (.+) plan(?: \(mock checkout\))?$/,
  );
  if (upgraded) return `Đã nâng cấp lên gói ${upgraded[1]}`;
  const cancellation = description.match(
    /^Cancellation scheduled for end of period \((.+) plan\)$/,
  );
  if (cancellation) return `Đã lên lịch hủy gói ${cancellation[1]} vào cuối kỳ`;
  const subscribed = description.match(/^Subscribed to (.+) plan$/);
  if (subscribed) return `Đã đăng ký gói ${subscribed[1]}`;
  if (description === 'Subscription canceled and reverted to Free plan') {
    return 'Gói đăng ký đã hủy và chuyển về gói Miễn phí';
  }
  const updated = description.match(/^Subscription updated \((.+)\)$/);
  if (updated)
    return `Gói đăng ký đã cập nhật (${subscriptionStatusLabel(updated[1].toUpperCase())})`;
  return description;
}

function QuotaBar({
  label,
  current,
  max,
  icon,
}: {
  label: string;
  current: number;
  max: number;
  icon: React.ReactNode;
}) {
  const isUnlimited = max < 0;
  const pct = isUnlimited
    ? 0
    : Math.min(100, Math.round((current / Math.max(1, max)) * 100));
  const isWarning = !isUnlimited && pct >= 80 && pct < 100;
  const isExceeded = !isUnlimited && current >= max;

  return (
    <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/60 p-4">
      <div className="flex items-center justify-between text-xs text-zinc-400">
        <span className="inline-flex items-center gap-1.5 font-medium text-zinc-300">
          {icon}
          {label}
        </span>
        <span className="font-mono text-zinc-200">
          {current.toLocaleString()} /{' '}
          {isUnlimited ? 'Không giới hạn' : max.toLocaleString()}
        </span>
      </div>
      {!isUnlimited && (
        <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-zinc-800">
          <div
            className={`h-full rounded-full transition-all ${
              isExceeded
                ? 'bg-red-500'
                : isWarning
                  ? 'bg-amber-400'
                  : 'bg-emerald-500'
            }`}
            style={{ width: `${pct}%` }}
          />
        </div>
      )}
    </div>
  );
}

function BillingPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [user, setUser] = useState<AuthUserDto | null>(null);
  const [workspaces, setWorkspaces] = useState<WorkspaceDto[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string>('');
  const [overview, setOverview] = useState<BillingOverviewDto | null>(null);

  const [bootstrapping, setBootstrapping] = useState(true);
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [actionPlanCode, setActionPlanCode] = useState<string | null>(null);
  const [openingPortal, setOpeningPortal] = useState(false);
  const [canceling, setCanceling] = useState(false);

  const [banner, setBanner] = useState<{
    type: 'success' | 'info' | 'error';
    text: string;
  } | null>(null);

  const loadOverview = useCallback(async (workspaceId: string) => {
    if (!workspaceId) {
      setOverview(null);
      return;
    }
    setLoadingOverview(true);
    try {
      const data = await api.billing.getOverview(workspaceId);
      setOverview(data);
    } catch (err) {
      setBanner({
        type: 'error',
        text: getErrorMessage(err, 'Không thể tải thông tin thanh toán.'),
      });
    } finally {
      setLoadingOverview(false);
    }
  }, []);

  useEffect(() => {
    const checkoutParam = searchParams.get('checkout');
    if (checkoutParam === 'success') {
      setBanner({
        type: 'success',
        text: 'Đã cập nhật gói đăng ký. Gói và hạn mức sử dụng mới đã được kích hoạt.',
      });
    } else if (checkoutParam === 'canceled') {
      setBanner({
        type: 'info',
        text: 'Bạn đã hủy thanh toán. Gói hiện tại vẫn được giữ nguyên.',
      });
    }
  }, [searchParams]);

  useEffect(() => {
    const token = getToken();
    if (!token) {
      router.replace('/login');
      return;
    }

    let cancelled = false;
    async function bootstrap() {
      try {
        const [me, wsList] = await Promise.all([
          api.auth.me(),
          api.workspaces.list(),
        ]);
        if (cancelled) return;
        setUser(me);
        setWorkspaces(wsList);

        const savedId = getSavedWorkspaceId();
        const initialWs =
          (savedId && wsList.find((w) => w.id === savedId)?.id) ||
          wsList[0]?.id ||
          '';
        setActiveWorkspaceId(initialWs);
        if (initialWs) {
          setSavedWorkspaceId(initialWs);
          await loadOverview(initialWs);
        }
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiClientError && err.statusCode === 401) {
          clearToken();
          router.replace('/login');
          return;
        }
        setBanner({
          type: 'error',
          text: getErrorMessage(err, 'Không thể tải trang thanh toán.'),
        });
      } finally {
        if (!cancelled) setBootstrapping(false);
      }
    }

    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [router, loadOverview]);

  const handleWorkspaceChange = async (workspaceId: string) => {
    setActiveWorkspaceId(workspaceId);
    setSavedWorkspaceId(workspaceId);
    setBanner(null);
    await loadOverview(workspaceId);
  };

  const handleSelectPlan = async (plan: PlanDto) => {
    if (!activeWorkspaceId) return;
    setActionPlanCode(plan.code);
    setBanner(null);
    try {
      const res = await api.billing.createCheckout(
        activeWorkspaceId,
        plan.code,
      );
      if (res.mode === 'stripe') {
        window.location.href = res.url;
        return;
      }
      await loadOverview(activeWorkspaceId);
      setBanner({
        type: 'success',
        text: `Không gian làm việc đã chuyển sang gói ${planDisplayName(plan)}.`,
      });
    } catch (err) {
      setBanner({
        type: 'error',
        text: getErrorMessage(err, 'Không thể cập nhật gói đăng ký.'),
      });
    } finally {
      setActionPlanCode(null);
    }
  };

  const handleOpenPortal = async () => {
    if (!activeWorkspaceId) return;
    setOpeningPortal(true);
    setBanner(null);
    try {
      const res = await api.billing.createPortal(activeWorkspaceId);
      if (res.mode === 'stripe') {
        window.location.href = res.url;
        return;
      }
      setBanner({
        type: 'info',
        text: 'Cổng quản lý khách hàng Stripe đang ở chế độ thử nghiệm (chưa cấu hình STRIPE_SECRET_KEY).',
      });
    } catch (err) {
      setBanner({
        type: 'error',
        text: getErrorMessage(err, 'Không thể mở cổng thanh toán.'),
      });
    } finally {
      setOpeningPortal(false);
    }
  };

  const handleCancelSubscription = async () => {
    if (!activeWorkspaceId) return;
    setCanceling(true);
    setBanner(null);
    try {
      await api.billing.cancelSubscription(activeWorkspaceId);
      await loadOverview(activeWorkspaceId);
      setBanner({
        type: 'info',
        text: 'Gói đăng ký sẽ được hủy vào cuối kỳ thanh toán hiện tại.',
      });
    } catch (err) {
      setBanner({
        type: 'error',
        text: getErrorMessage(err, 'Không thể lên lịch hủy gói.'),
      });
    } finally {
      setCanceling(false);
    }
  };

  const activeWorkspace = useMemo(
    () => workspaces.find((w) => w.id === activeWorkspaceId) || null,
    [workspaces, activeWorkspaceId],
  );

  if (bootstrapping) {
    return (
      <div className="min-h-screen bg-zinc-950 flex items-center justify-center">
        <div className="flex items-center gap-3 text-zinc-400">
          <Loader2 className="h-5 w-5 animate-spin text-amber-400" />
          <span className="text-sm">
            Đang tải thông tin thanh toán và các gói...
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <StudioNavbar
        user={user}
        rightSlot={
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-zinc-700 hover:bg-zinc-800 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Quay lại album</span>
          </Link>
        }
      />

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-zinc-800/80 pb-6">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-white">
              Thanh toán &amp; Gói đăng ký
            </h1>
            <p className="mt-1 text-sm text-zinc-400">
              Quản lý gói dịch vụ, hạn mức album và ảnh cùng lịch sử hóa đơn.
            </p>
          </div>

          <div className="relative flex items-center">
            <Building2 className="pointer-events-none absolute left-3 h-4 w-4 text-zinc-500" />
            <select
              aria-label="Chọn không gian làm việc"
              value={activeWorkspaceId}
              onChange={(e) => handleWorkspaceChange(e.target.value)}
              disabled={workspaces.length === 0}
              className="rounded-xl border border-zinc-800 bg-zinc-900 pl-9 pr-8 py-2 text-sm text-zinc-100 outline-none transition focus:border-amber-500/60"
            >
              {workspaces.length === 0 ? (
                <option value="">Chưa có không gian làm việc</option>
              ) : (
                workspaces.map((ws) => (
                  <option key={ws.id} value={ws.id}>
                    {ws.name}
                  </option>
                ))
              )}
            </select>
          </div>
        </div>

        {/* Status Banner */}
        {banner && (
          <div
            className={`mt-6 flex items-center justify-between rounded-xl border px-4 py-3 text-sm ${
              banner.type === 'success'
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                : banner.type === 'error'
                  ? 'border-red-500/30 bg-red-500/10 text-red-300'
                  : 'border-amber-500/30 bg-amber-500/10 text-amber-200'
            }`}
          >
            <div className="flex items-center gap-2">
              {banner.type === 'success' ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : banner.type === 'error' ? (
                <AlertTriangle className="h-4 w-4 shrink-0" />
              ) : (
                <Sparkles className="h-4 w-4 shrink-0" />
              )}
              <span>{banner.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="opacity-70 hover:opacity-100"
              aria-label="Đóng thông báo"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {loadingOverview && !overview ? (
          <div className="mt-12 flex items-center justify-center py-12 text-zinc-400">
            <Loader2 className="h-5 w-5 animate-spin text-amber-400 mr-2.5" />
            <span className="text-sm">Đang tải chi tiết gói đăng ký...</span>
          </div>
        ) : !overview ? (
          <div className="mt-12 rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/40 p-12 text-center">
            <CreditCard className="mx-auto h-10 w-10 text-zinc-500" />
            <h2 className="mt-4 text-lg font-medium text-zinc-200">
              Chưa chọn không gian làm việc
            </h2>
            <p className="mt-1.5 text-sm text-zinc-400">
              Hãy tạo không gian làm việc trong bảng điều khiển để quản lý thanh
              toán.
            </p>
          </div>
        ) : (
          <div className="mt-8 space-y-10">
            {/* Gói hiện tại & Usage Summary */}
            <section className="grid gap-6 lg:grid-cols-3">
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                      Gói hiện tại
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                        overview.subscription.status === 'ACTIVE'
                          ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                          : overview.subscription.status === 'PAST_DUE'
                            ? 'bg-red-500/15 text-red-300 border border-red-500/30'
                            : 'bg-zinc-800 text-zinc-300 border border-zinc-700'
                      }`}
                    >
                      {subscriptionStatusLabel(overview.subscription.status)}
                    </span>
                  </div>

                  <div className="mt-3 flex items-baseline gap-2">
                    <h2 className="text-2xl font-bold text-white">
                      {planDisplayName(overview.plan)}
                    </h2>
                    <span className="text-sm text-zinc-400">
                      {formatMoney(
                        overview.plan.priceCents,
                        overview.plan.currency,
                      )}{' '}
                      / tháng
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-zinc-400">
                    Không gian làm việc:{' '}
                    <span className="text-zinc-200">
                      {activeWorkspace?.name}
                    </span>
                  </p>

                  {overview.subscription.currentPeriodEnd && (
                    <p className="mt-3 text-xs text-zinc-400">
                      {overview.subscription.cancelAtPeriodEnd
                        ? 'Hủy vào ngày '
                        : 'Kỳ hiện tại kết thúc vào ngày '}
                      <span className="text-zinc-200">
                        {formatDate(overview.subscription.currentPeriodEnd)}
                      </span>
                    </p>
                  )}
                </div>

                <div className="mt-6 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleOpenPortal}
                    disabled={openingPortal}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-800 px-3.5 py-2 text-xs font-medium text-zinc-200 transition hover:bg-zinc-700 disabled:opacity-50"
                  >
                    {openingPortal ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <ExternalLink className="h-3.5 w-3.5" />
                    )}
                    <span>Quản lý thanh toán</span>
                  </button>

                  {overview.plan.code !== 'free' &&
                    !overview.subscription.cancelAtPeriodEnd && (
                      <button
                        type="button"
                        onClick={handleCancelSubscription}
                        disabled={canceling}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2 text-xs font-medium text-zinc-400 transition hover:border-red-500/40 hover:text-red-300 disabled:opacity-50"
                      >
                        {canceling ? 'Đang hủy...' : 'Hủy gói'}
                      </button>
                    )}
                </div>
              </div>

              <div className="lg:col-span-2 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-white">
                    Mức sử dụng &amp; Hạn mức
                  </h2>
                  <span className="text-xs text-zinc-400">
                    Dung lượng đã dùng:{' '}
                    {formatBytes(overview.usage.storageBytes)}
                  </span>
                </div>

                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <QuotaBar
                    label="Album"
                    current={overview.usage.albumsCount}
                    max={overview.usage.maxAlbums}
                    icon={<FolderOpen className="h-3.5 w-3.5 text-amber-400" />}
                  />
                  <QuotaBar
                    label="Tổng số ảnh"
                    current={overview.usage.photosCount}
                    max={overview.usage.maxTotalPhotos}
                    icon={<Images className="h-3.5 w-3.5 text-amber-400" />}
                  />
                </div>

                <div className="mt-4 rounded-xl border border-zinc-800/80 bg-zinc-950/60 px-4 py-3 flex items-center justify-between text-xs">
                  <span className="text-zinc-400">
                    Số ảnh tối đa trong mỗi album
                  </span>
                  <span className="font-mono font-medium text-zinc-200">
                    {overview.usage.maxPhotosPerAlbum < 0
                      ? 'Không giới hạn'
                      : overview.usage.maxPhotosPerAlbum.toLocaleString()}
                  </span>
                </div>
              </div>
            </section>

            {/* Các gói dịch vụ */}
            <section>
              <h2 className="text-lg font-semibold text-white">
                Các gói dịch vụ hiện có
              </h2>
              <p className="mt-1 text-sm text-zinc-400">
                Bạn có thể nâng cấp hoặc đổi gói bất cứ lúc nào. Hạn mức mới có
                hiệu lực ngay.
              </p>

              <div className="mt-5 grid gap-5 md:grid-cols-3">
                {overview.availablePlans.map((plan) => {
                  const isCurrent = plan.code === overview.plan.code;
                  const isUpgrade = plan.priceCents > overview.plan.priceCents;
                  const isBusy = actionPlanCode === plan.code;

                  return (
                    <div
                      key={plan.id}
                      className={`flex flex-col justify-between rounded-2xl border p-6 transition ${
                        isCurrent
                          ? 'border-amber-500/60 bg-amber-500/5'
                          : 'border-zinc-800 bg-zinc-900/50 hover:border-zinc-700'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between">
                          <h3 className="text-lg font-semibold text-white">
                            {planDisplayName(plan)}
                          </h3>
                          {isCurrent && (
                            <span className="rounded-full bg-amber-500/15 border border-amber-500/30 px-2.5 py-0.5 text-[11px] font-medium text-amber-300">
                              Đang dùng
                            </span>
                          )}
                        </div>

                        <div className="mt-3 flex items-baseline gap-1">
                          <span className="text-3xl font-bold text-white">
                            {formatMoney(plan.priceCents, plan.currency)}
                          </span>
                          <span className="text-xs text-zinc-400">/ tháng</span>
                        </div>

                        {planDisplayDescription(plan) && (
                          <p className="mt-2 text-xs text-zinc-400 leading-relaxed">
                            {planDisplayDescription(plan)}
                          </p>
                        )}

                        <ul className="mt-5 space-y-2.5">
                          {planDisplayFeatures(plan).map((feat) => (
                            <li
                              key={feat}
                              className="flex items-start gap-2 text-xs text-zinc-300"
                            >
                              <Check className="h-4 w-4 shrink-0 text-amber-400" />
                              <span>{feat}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      <button
                        type="button"
                        disabled={isCurrent || isBusy}
                        onClick={() => handleSelectPlan(plan)}
                        className={`mt-6 w-full inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
                          isCurrent
                            ? 'border border-zinc-800 bg-zinc-900 text-zinc-500 cursor-default'
                            : isUpgrade
                              ? 'bg-amber-500 text-zinc-950 hover:bg-amber-400 disabled:opacity-50'
                              : 'border border-zinc-700 bg-zinc-800 text-zinc-100 hover:bg-zinc-700 disabled:opacity-50'
                        }`}
                      >
                        {isBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                        <span>
                          {isCurrent
                            ? 'Gói hiện tại'
                            : isUpgrade
                              ? `Nâng cấp lên ${planDisplayName(plan)}`
                              : `Chuyển sang ${planDisplayName(plan)}`}
                        </span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Lịch sử thanh toán */}
            <section className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-6">
              <div className="flex items-center gap-2">
                <Receipt className="h-4 w-4 text-amber-400" />
                <h2 className="text-base font-semibold text-white">
                  Lịch sử thanh toán
                </h2>
              </div>

              {overview.history.length === 0 ? (
                <p className="mt-4 text-sm text-zinc-400">
                  Chưa có hóa đơn hoặc giao dịch thanh toán nào được ghi nhận
                  cho không gian làm việc này.
                </p>
              ) : (
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-zinc-800 text-xs text-zinc-400">
                        <th className="pb-3 font-medium">Ngày</th>
                        <th className="pb-3 font-medium">Mô tả</th>
                        <th className="pb-3 font-medium">Số tiền</th>
                        <th className="pb-3 font-medium">Trạng thái</th>
                        <th className="pb-3 font-medium text-right">Hóa đơn</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/70">
                      {overview.history.map((item) => (
                        <tr key={item.id} className="text-zinc-300">
                          <td className="py-3 text-xs text-zinc-400 whitespace-nowrap">
                            {formatDate(item.createdAt)}
                          </td>
                          <td className="py-3 text-xs">
                            {billingDescriptionLabel(
                              item.description,
                              item.type,
                            )}
                          </td>
                          <td className="py-3 text-xs font-mono">
                            {formatMoney(item.amountCents, item.currency)}
                          </td>
                          <td className="py-3 text-xs">
                            <span
                              className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                                item.status === 'paid'
                                  ? 'bg-emerald-500/15 text-emerald-300'
                                  : item.status === 'failed'
                                    ? 'bg-red-500/15 text-red-300'
                                    : 'bg-zinc-800 text-zinc-300'
                              }`}
                            >
                              {invoiceStatusLabel(item.status)}
                            </span>
                          </td>
                          <td className="py-3 text-xs text-right">
                            {item.hostedInvoiceUrl ? (
                              <a
                                href={item.hostedInvoiceUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-amber-400 hover:text-amber-300"
                              >
                                <span>Xem</span>
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            ) : (
                              <span className="text-zinc-600">—</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        )}
      </main>
    </div>
  );
}

export default function BillingPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-zinc-950 flex items-center justify-center">
          <Loader2 className="h-5 w-5 animate-spin text-amber-400" />
        </div>
      }
    >
      <BillingPageContent />
    </Suspense>
  );
}
