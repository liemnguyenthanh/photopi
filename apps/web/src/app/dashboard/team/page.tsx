'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Globe,
  Loader2,
  Mail,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  ApiClientError,
  clearToken,
  deleteCustomDomain,
  getCustomDomain,
  getErrorMessage,
  getMe,
  getSavedWorkspaceId,
  getToken,
  inviteMember,
  listInvitations,
  listMembers,
  listWorkspaces,
  removeMember,
  revokeInvitation,
  setCustomDomain,
  setSavedWorkspaceId,
  updateMemberRole,
  verifyCustomDomain,
  type AuthUserDto,
  type CustomDomainDto,
  type WorkspaceDto,
  type WorkspaceInvitationDto,
  type WorkspaceMemberDto,
  type WorkspaceRole,
} from '@/lib/api';
import { StudioNavbar } from '@/components/StudioNavbar';

const ASSIGNABLE_ROLES: WorkspaceRole[] = ['ADMIN', 'MEMBER', 'REVIEWER'];

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function getRoleBadgeClass(role: WorkspaceRole): string {
  switch (role) {
    case 'OWNER':
      return 'border-amber-500/40 bg-amber-500/15 text-amber-300';
    case 'ADMIN':
      return 'border-sky-500/40 bg-sky-500/15 text-sky-300';
    case 'REVIEWER':
      return 'border-purple-500/40 bg-purple-500/15 text-purple-300';
    default:
      return 'border-zinc-700 bg-zinc-800 text-zinc-300';
  }
}

export default function TeamPage() {
  const router = useRouter();

  const [user, setUser] = useState<AuthUserDto | null>(null);
  const [workspaces, setWorkspaces] = useState<WorkspaceDto[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string>('');

  const [members, setMembers] = useState<WorkspaceMemberDto[]>([]);
  const [invitations, setInvitations] = useState<WorkspaceInvitationDto[]>([]);
  const [domainInfo, setDomainInfo] = useState<CustomDomainDto | null>(null);

  const [bootstrapping, setBootstrapping] = useState(true);
  const [loadingWorkspaceData, setLoadingWorkspaceData] = useState(false);

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<WorkspaceRole>('MEMBER');
  const [inviting, setInviting] = useState(false);

  const [updatingMemberId, setUpdatingMemberId] = useState<string | null>(null);
  const [removingMemberId, setRemovingMemberId] = useState<string | null>(null);
  const [revokingInvitationId, setRevokingInvitationId] = useState<
    string | null
  >(null);

  const [domainInput, setDomainInput] = useState('');
  const [savingDomain, setSavingDomain] = useState(false);
  const [verifyingDomain, setVerifyingDomain] = useState(false);
  const [deletingDomain, setDeletingDomain] = useState(false);
  const [copiedField, setCopiedField] = useState<'name' | 'value' | null>(null);

  const [banner, setBanner] = useState<{
    type: 'success' | 'info' | 'error';
    text: string;
  } | null>(null);

  const loadWorkspaceData = useCallback(async (workspaceId: string) => {
    if (!workspaceId) {
      setMembers([]);
      setInvitations([]);
      setDomainInfo(null);
      setDomainInput('');
      return;
    }
    setLoadingWorkspaceData(true);
    try {
      const [memberList, invitationList, domain] = await Promise.all([
        listMembers(workspaceId),
        listInvitations(workspaceId),
        getCustomDomain(workspaceId),
      ]);
      setMembers(memberList);
      setInvitations(invitationList);
      setDomainInfo(domain);
      setDomainInput(domain.customDomain || '');
    } catch (err) {
      setBanner({
        type: 'error',
        text: getErrorMessage(
          err,
          'Failed to load workspace team & domain settings.',
        ),
      });
    } finally {
      setLoadingWorkspaceData(false);
    }
  }, []);

  useEffect(() => {
    const token = getToken();
    if (!token) {
      router.replace('/login');
      return;
    }

    let cancelled = false;
    async function bootstrap() {
      try {
        const [me, wsList] = await Promise.all([getMe(), listWorkspaces()]);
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
          await loadWorkspaceData(initialWs);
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
          text: getErrorMessage(err, 'Failed to load team page.'),
        });
      } finally {
        if (!cancelled) setBootstrapping(false);
      }
    }

    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [router, loadWorkspaceData]);

  const handleWorkspaceChange = async (workspaceId: string) => {
    setActiveWorkspaceId(workspaceId);
    setSavedWorkspaceId(workspaceId);
    setBanner(null);
    await loadWorkspaceData(workspaceId);
  };

  const handleInviteMember = async (e: React.FormEvent) => {
    e.preventDefault();
    const email = inviteEmail.trim();
    if (!activeWorkspaceId || !email) return;

    setInviting(true);
    setBanner(null);
    try {
      const created = await inviteMember(activeWorkspaceId, {
        email,
        role: inviteRole,
      });
      setInvitations((prev) => [created, ...prev]);
      setInviteEmail('');
      setBanner({
        type: 'success',
        text: `Invitation sent to ${created.email} as ${created.role}.`,
      });
    } catch (err) {
      setBanner({
        type: 'error',
        text: getErrorMessage(err, 'Failed to invite member.'),
      });
    } finally {
      setInviting(false);
    }
  };

  const handleRoleChange = async (memberId: string, role: WorkspaceRole) => {
    if (!activeWorkspaceId) return;
    setUpdatingMemberId(memberId);
    setBanner(null);
    try {
      const updated = await updateMemberRole(activeWorkspaceId, memberId, role);
      setMembers((prev) => prev.map((m) => (m.id === memberId ? updated : m)));
      setBanner({
        type: 'success',
        text: `Updated ${updated.name || updated.email}'s role to ${updated.role}.`,
      });
    } catch (err) {
      setBanner({
        type: 'error',
        text: getErrorMessage(err, 'Failed to update member role.'),
      });
    } finally {
      setUpdatingMemberId(null);
    }
  };

  const handleRemoveMember = async (member: WorkspaceMemberDto) => {
    if (!activeWorkspaceId) return;
    setRemovingMemberId(member.id);
    setBanner(null);
    try {
      await removeMember(activeWorkspaceId, member.id);
      setMembers((prev) => prev.filter((m) => m.id !== member.id));
      setBanner({
        type: 'info',
        text: `Removed ${member.name || member.email} from the workspace.`,
      });
    } catch (err) {
      setBanner({
        type: 'error',
        text: getErrorMessage(err, 'Failed to remove member.'),
      });
    } finally {
      setRemovingMemberId(null);
    }
  };

  const handleRevokeInvitation = async (invitation: WorkspaceInvitationDto) => {
    if (!activeWorkspaceId) return;
    setRevokingInvitationId(invitation.id);
    setBanner(null);
    try {
      await revokeInvitation(activeWorkspaceId, invitation.id);
      setInvitations((prev) => prev.filter((inv) => inv.id !== invitation.id));
      setBanner({
        type: 'info',
        text: `Revoked invitation for ${invitation.email}.`,
      });
    } catch (err) {
      setBanner({
        type: 'error',
        text: getErrorMessage(err, 'Failed to revoke invitation.'),
      });
    } finally {
      setRevokingInvitationId(null);
    }
  };

  const handleSaveDomain = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = domainInput.trim().toLowerCase();
    if (!activeWorkspaceId || !cleaned) return;

    setSavingDomain(true);
    setBanner(null);
    try {
      const updated = await setCustomDomain(activeWorkspaceId, cleaned);
      setDomainInfo(updated);
      setDomainInput(updated.customDomain || cleaned);
      setBanner({
        type: 'success',
        text: `Custom domain ${updated.customDomain} saved. Add the DNS TXT record below to verify ownership.`,
      });
    } catch (err) {
      setBanner({
        type: 'error',
        text: getErrorMessage(err, 'Failed to save custom domain.'),
      });
    } finally {
      setSavingDomain(false);
    }
  };

  const handleVerifyDomain = async () => {
    if (!activeWorkspaceId) return;
    setVerifyingDomain(true);
    setBanner(null);
    try {
      const updated = await verifyCustomDomain(activeWorkspaceId);
      setDomainInfo(updated);
      setBanner({
        type: updated.verified ? 'success' : 'info',
        text: updated.verified
          ? `Domain ${updated.customDomain} is verified and active!`
          : 'DNS verification record not found yet. Please wait for DNS propagation and try again.',
      });
    } catch (err) {
      setBanner({
        type: 'error',
        text: getErrorMessage(err, 'Domain verification failed.'),
      });
    } finally {
      setVerifyingDomain(false);
    }
  };

  const handleDeleteDomain = async () => {
    if (!activeWorkspaceId) return;
    setDeletingDomain(true);
    setBanner(null);
    try {
      const updated = await deleteCustomDomain(activeWorkspaceId);
      setDomainInfo(updated);
      setDomainInput('');
      setBanner({
        type: 'info',
        text: 'Custom domain removed from this workspace.',
      });
    } catch (err) {
      setBanner({
        type: 'error',
        text: getErrorMessage(err, 'Failed to remove custom domain.'),
      });
    } finally {
      setDeletingDomain(false);
    }
  };

  const handleCopy = async (field: 'name' | 'value', text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  if (bootstrapping) {
    return (
      <div className="min-h-screen bg-zinc-950 flex items-center justify-center">
        <div className="flex items-center gap-3 text-zinc-400">
          <Loader2 className="h-5 w-5 animate-spin text-amber-400" />
          <span className="text-sm">Loading team &amp; domain settings...</span>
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
            <span>Back to Albums</span>
          </Link>
        }
      />

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-zinc-800/80 pb-6">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-white">
              Team &amp; Custom Domain
            </h1>
            <p className="mt-1 text-sm text-zinc-400">
              Manage workspace collaborators, pending invitations, and your
              custom gallery domain.
            </p>
          </div>

          <div className="relative flex items-center">
            <Building2 className="pointer-events-none absolute left-3 h-4 w-4 text-zinc-500" />
            <select
              aria-label="Select workspace"
              value={activeWorkspaceId}
              onChange={(e) => handleWorkspaceChange(e.target.value)}
              disabled={workspaces.length === 0}
              className="rounded-xl border border-zinc-800 bg-zinc-900 pl-9 pr-8 py-2 text-sm text-zinc-100 outline-none transition focus:border-amber-500/60"
            >
              {workspaces.length === 0 ? (
                <option value="">No workspaces</option>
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
                <ShieldCheck className="h-4 w-4 shrink-0" />
              )}
              <span>{banner.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="ml-4 rounded-lg p-1 text-current/70 hover:bg-white/5 hover:text-current"
              aria-label="Dismiss message"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {loadingWorkspaceData ? (
          <div className="mt-10 flex items-center justify-center py-16 text-zinc-400">
            <Loader2 className="mr-2.5 h-5 w-5 animate-spin text-amber-400" />
            <span className="text-sm">Loading workspace settings...</span>
          </div>
        ) : (
          <div className="mt-8 grid gap-8 lg:grid-cols-3">
            {/* Left 2 columns: Team Members + Invitations */}
            <div className="space-y-8 lg:col-span-2">
              {/* Invite Member Card */}
              <section className="rounded-2xl border border-zinc-800/80 bg-zinc-900/60 p-6">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-400">
                    <UserPlus className="h-4 w-4" />
                  </div>
                  <div>
                    <h2 className="text-base font-semibold text-white">
                      Invite Team Member
                    </h2>
                    <p className="text-xs text-zinc-400">
                      Send an invitation to collaborate on albums and client
                      reviews.
                    </p>
                  </div>
                </div>

                <form
                  onSubmit={handleInviteMember}
                  className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center"
                >
                  <div className="relative flex-1">
                    <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                    <input
                      type="email"
                      required
                      value={inviteEmail}
                      onChange={(e) => setInviteEmail(e.target.value)}
                      placeholder="colleague@studio.com"
                      className="w-full rounded-xl border border-zinc-800 bg-zinc-950 pl-9 pr-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 outline-none transition focus:border-amber-500/60"
                    />
                  </div>
                  <select
                    aria-label="Invitation role"
                    value={inviteRole}
                    onChange={(e) =>
                      setInviteRole(e.target.value as WorkspaceRole)
                    }
                    className="rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm text-zinc-100 outline-none transition focus:border-amber-500/60"
                  >
                    {ASSIGNABLE_ROLES.map((role) => (
                      <option key={role} value={role}>
                        {role}
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    disabled={inviting || !activeWorkspaceId}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-amber-400 disabled:opacity-50"
                  >
                    {inviting ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <UserPlus className="h-4 w-4" />
                    )}
                    <span>{inviting ? 'Sending...' : 'Send Invite'}</span>
                  </button>
                </form>
              </section>

              {/* Team Members List */}
              <section className="rounded-2xl border border-zinc-800/80 bg-zinc-900/60 p-6">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-950 text-amber-400">
                      <Users className="h-4 w-4" />
                    </div>
                    <div>
                      <h2 className="text-base font-semibold text-white">
                        Team Members
                      </h2>
                      <p className="text-xs text-zinc-400">
                        {members.length}{' '}
                        {members.length === 1 ? 'member' : 'members'} in this
                        workspace
                      </p>
                    </div>
                  </div>
                </div>

                {members.length === 0 ? (
                  <p className="mt-6 rounded-xl border border-dashed border-zinc-800 bg-zinc-950/50 py-8 text-center text-sm text-zinc-500">
                    No team members found for this workspace.
                  </p>
                ) : (
                  <div className="mt-5 divide-y divide-zinc-800/80 rounded-xl border border-zinc-800/80 bg-zinc-950/50">
                    {members.map((member) => {
                      const isOwner = member.role === 'OWNER';
                      const isSelf = user?.id === member.userId;
                      return (
                        <div
                          key={member.id}
                          className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <p className="truncate text-sm font-medium text-zinc-100">
                                {member.name || member.email}
                              </p>
                              {isSelf && (
                                <span className="rounded-md bg-zinc-800 px-1.5 py-0.5 text-[10px] font-medium text-zinc-400">
                                  You
                                </span>
                              )}
                            </div>
                            <p className="truncate text-xs text-zinc-500">
                              {member.email}
                            </p>
                          </div>

                          <div className="flex items-center gap-2.5">
                            {isOwner ? (
                              <span
                                className={`inline-flex items-center rounded-lg border px-2.5 py-1 text-xs font-medium ${getRoleBadgeClass(member.role)}`}
                              >
                                OWNER
                              </span>
                            ) : (
                              <select
                                aria-label={`Role for ${member.email}`}
                                value={member.role}
                                disabled={updatingMemberId === member.id}
                                onChange={(e) =>
                                  handleRoleChange(
                                    member.id,
                                    e.target.value as WorkspaceRole,
                                  )
                                }
                                className="rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-200 outline-none transition focus:border-amber-500/60 disabled:opacity-50"
                              >
                                {ASSIGNABLE_ROLES.map((role) => (
                                  <option key={role} value={role}>
                                    {role}
                                  </option>
                                ))}
                              </select>
                            )}

                            {!isOwner && (
                              <button
                                type="button"
                                onClick={() => handleRemoveMember(member)}
                                disabled={removingMemberId === member.id}
                                className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-400 transition hover:border-red-500/40 hover:bg-red-500/10 hover:text-red-300 disabled:opacity-50"
                                title="Remove member"
                              >
                                {removingMemberId === member.id ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Trash2 className="h-3.5 w-3.5" />
                                )}
                                <span className="hidden sm:inline">Remove</span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Pending Invitations */}
              <section className="rounded-2xl border border-zinc-800/80 bg-zinc-900/60 p-6">
                <h2 className="text-base font-semibold text-white">
                  Pending Invitations
                </h2>
                <p className="mt-0.5 text-xs text-zinc-400">
                  Invitations waiting to be accepted by recipients.
                </p>

                {invitations.length === 0 ? (
                  <p className="mt-4 rounded-xl border border-dashed border-zinc-800 bg-zinc-950/50 py-6 text-center text-sm text-zinc-500">
                    No pending invitations.
                  </p>
                ) : (
                  <div className="mt-4 divide-y divide-zinc-800/80 rounded-xl border border-zinc-800/80 bg-zinc-950/50">
                    {invitations.map((inv) => (
                      <div
                        key={inv.id}
                        className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="truncate text-sm font-medium text-zinc-100">
                              {inv.email}
                            </p>
                            <span
                              className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium ${getRoleBadgeClass(inv.role)}`}
                            >
                              {inv.role}
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs text-zinc-500">
                            Status: {inv.status} · Expires{' '}
                            {formatDate(inv.expiresAt)}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleRevokeInvitation(inv)}
                          disabled={revokingInvitationId === inv.id}
                          className="inline-flex items-center gap-1.5 self-start rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-red-500/40 hover:bg-red-500/10 hover:text-red-300 disabled:opacity-50 sm:self-auto"
                        >
                          {revokingInvitationId === inv.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <X className="h-3.5 w-3.5" />
                          )}
                          <span>Revoke</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>

            {/* Right column: Custom Domain */}
            <div className="space-y-6">
              <section className="rounded-2xl border border-zinc-800/80 bg-zinc-900/60 p-6">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-400">
                      <Globe className="h-4 w-4" />
                    </div>
                    <div>
                      <h2 className="text-base font-semibold text-white">
                        Custom Domain
                      </h2>
                      <p className="text-xs text-zinc-400">
                        Serve client galleries on your own domain.
                      </p>
                    </div>
                  </div>
                  {domainInfo?.customDomain && (
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                        domainInfo.verified
                          ? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
                          : 'border-amber-500/30 bg-amber-500/15 text-amber-300'
                      }`}
                    >
                      {domainInfo.verified ? 'Verified' : 'Pending DNS'}
                    </span>
                  )}
                </div>

                <form onSubmit={handleSaveDomain} className="mt-5 space-y-3">
                  <div>
                    <label
                      htmlFor="custom-domain-input"
                      className="block text-xs font-medium text-zinc-400"
                    >
                      Domain hostname
                    </label>
                    <input
                      id="custom-domain-input"
                      type="text"
                      value={domainInput}
                      onChange={(e) => setDomainInput(e.target.value)}
                      placeholder="gallery.yourstudio.com"
                      className="mt-1.5 w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 outline-none transition focus:border-amber-500/60"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={
                      savingDomain || !domainInput.trim() || !activeWorkspaceId
                    }
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-amber-400 disabled:opacity-50"
                  >
                    {savingDomain && (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    )}
                    <span>
                      {domainInfo?.customDomain
                        ? 'Update Domain'
                        : 'Save Domain'}
                    </span>
                  </button>
                </form>

                {domainInfo?.customDomain && (
                  <div className="mt-6 space-y-4 border-t border-zinc-800/80 pt-5">
                    <div>
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                        DNS TXT Verification Record
                      </h3>
                      <p className="mt-1 text-xs text-zinc-500">
                        Add this TXT record to your DNS provider, then click
                        Verify Domain.
                      </p>
                    </div>

                    <div className="space-y-2.5 rounded-xl border border-zinc-800 bg-zinc-950 p-3.5 text-xs">
                      <div>
                        <span className="text-zinc-500">
                          Record Name / Host
                        </span>
                        <div className="mt-1 flex items-center justify-between gap-2">
                          <code className="truncate font-mono text-zinc-200">
                            {domainInfo.dnsRecordName ||
                              '_photopi-verification'}
                          </code>
                          {domainInfo.dnsRecordName && (
                            <button
                              type="button"
                              onClick={() =>
                                handleCopy('name', domainInfo.dnsRecordName!)
                              }
                              className="shrink-0 rounded-md p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
                              aria-label="Copy DNS record name"
                            >
                              {copiedField === 'name' ? (
                                <Check className="h-3.5 w-3.5 text-emerald-400" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="border-t border-zinc-800/80 pt-2.5">
                        <span className="text-zinc-500">TXT Value</span>
                        <div className="mt-1 flex items-center justify-between gap-2">
                          <code className="truncate font-mono text-amber-300">
                            {domainInfo.dnsRecordValue ||
                              domainInfo.verificationToken ||
                              '—'}
                          </code>
                          {(domainInfo.dnsRecordValue ||
                            domainInfo.verificationToken) && (
                            <button
                              type="button"
                              onClick={() =>
                                handleCopy(
                                  'value',
                                  domainInfo.dnsRecordValue ||
                                    domainInfo.verificationToken!,
                                )
                              }
                              className="shrink-0 rounded-md p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
                              aria-label="Copy DNS record value"
                            >
                              {copiedField === 'value' ? (
                                <Check className="h-3.5 w-3.5 text-emerald-400" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-col gap-2">
                      <button
                        type="button"
                        onClick={handleVerifyDomain}
                        disabled={verifyingDomain}
                        className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/15 px-4 py-2 text-xs font-semibold text-amber-300 transition hover:bg-amber-500/25 disabled:opacity-50"
                      >
                        {verifyingDomain ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <ShieldCheck className="h-3.5 w-3.5" />
                        )}
                        <span>
                          {verifyingDomain ? 'Verifying...' : 'Verify Domain'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={handleDeleteDomain}
                        disabled={deletingDomain}
                        className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-zinc-800 bg-zinc-950 px-4 py-2 text-xs font-medium text-zinc-400 transition hover:border-red-500/40 hover:bg-red-500/10 hover:text-red-300 disabled:opacity-50"
                      >
                        {deletingDomain ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                        <span>Remove Domain</span>
                      </button>
                    </div>
                  </div>
                )}
              </section>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
