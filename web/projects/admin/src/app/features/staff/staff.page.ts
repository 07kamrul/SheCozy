import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { firstValueFrom, map } from 'rxjs';

import { Toasts } from '@shecozy/core/toasts';
import { AdminAuth } from '../../core/admin-auth';
import { StaffApi } from '../../core/admin.services';
import { Role, StaffMember } from '../../core/admin.types';
import { IconComponent } from '../../shared/icon';
import { StatusBadgeComponent, actionRunner } from '../../shared/ui';

const MIN_PASSWORD = 10;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Groups "orders.read" style codes by their prefix for the role editor. */
export function groupPermissions(codes: readonly string[]): { group: string; codes: string[] }[] {
  const groups = new Map<string, string[]>();
  for (const code of codes) {
    const group = code.split('.')[0];
    groups.set(group, [...(groups.get(group) ?? []), code]);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([group, list]) => ({ group, codes: list }));
}

interface UserDraft {
  id: number | null;
  email: string;
  full_name: string;
  password: string;
  role_ids: readonly number[];
}

interface RoleDraft {
  id: number | null;
  name: string;
  description: string;
  permissions: readonly string[];
}

@Component({
  selector: 'sca-staff-page',
  imports: [DatePipe, StatusBadgeComponent, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:keydown.escape)': 'closeDrawers()',
  },
  template: `
    <div class="mb-5 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 class="text-2xl font-bold tracking-tight text-ink">Staff &amp; roles</h1>
        <p class="mt-0.5 text-sm text-muted">
          Manage team access, role permissions, and active staff accounts.
        </p>
      </div>
      <div class="flex flex-wrap items-center gap-2.5">
        <div class="inline-flex rounded-full border border-line bg-white p-1 shadow-xs" role="group">
          <button
            type="button"
            class="rounded-full px-3.5 py-1 text-xs font-semibold transition"
            [class]="tab() === 'users' ? 'bg-sidebar text-white' : 'text-muted hover:text-ink'"
            [attr.aria-pressed]="tab() === 'users'"
            (click)="tab.set('users')"
          >
            Users
          </button>
          <button
            type="button"
            class="rounded-full px-3.5 py-1 text-xs font-semibold transition"
            [class]="tab() === 'roles' ? 'bg-sidebar text-white' : 'text-muted hover:text-ink'"
            [attr.aria-pressed]="tab() === 'roles'"
            (click)="tab.set('roles')"
          >
            Roles
          </button>
        </div>

        @if (canWrite()) {
          @if (tab() === 'users') {
            <button type="button" class="btn-primary py-2 text-xs sm:text-sm" (click)="editUser(null)">
              <sca-icon name="plus" [size]="15" />
              <span>Invite staff</span>
            </button>
          } @else {
            <button type="button" class="btn-primary py-2 text-xs sm:text-sm" (click)="editRole(null)">
              <sca-icon name="plus" [size]="15" />
              <span>New role</span>
            </button>
          }
        }
      </div>
    </div>

    @if (tab() === 'users') {
      <div class="card overflow-hidden">
        <div class="overflow-x-auto">
          <table class="w-full">
            <thead>
              <tr>
                <th class="th-sc">Name</th>
                <th class="th-sc">Email</th>
                <th class="th-sc">Role</th>
                <th class="th-sc">Last login</th>
                <th class="th-sc">Status</th>
                <th class="th-sc text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              @for (u of users.value() ?? []; track u.id) {
                <tr class="transition hover:bg-surface-low/65">
                  <td class="td-sc font-bold text-ink">{{ u.full_name ?? '—' }}</td>
                  <td class="td-sc text-muted">{{ u.email }}</td>
                  <td class="td-sc font-mono text-xs font-semibold text-ink">{{ roleNames(u) }}</td>
                  <td class="td-sc text-muted">
                    {{ u.last_login_at ? (u.last_login_at | date: 'd MMM, h:mm a') : 'never' }}
                  </td>
                  <td class="td-sc"><sca-status [value]="u.status" /></td>
                  <td class="td-sc whitespace-nowrap text-right">
                    @if (canWrite() && u.id !== me()) {
                      <button
                        type="button"
                        class="text-xs font-bold text-brand-500 hover:underline"
                        (click)="editUser(u)"
                      >
                        Edit
                      </button>
                      <span class="mx-1.5 text-line">·</span>
                      <button
                        type="button"
                        class="text-xs font-semibold hover:underline"
                        [class]="u.status === 'active' ? 'text-error' : 'text-success'"
                        [disabled]="busy()"
                        (click)="toggleBlock(u)"
                      >
                        {{ u.status === 'active' ? 'Block' : 'Unblock' }}
                      </button>
                    } @else if (u.id === me()) {
                      <span class="text-xs text-muted">You</span>
                    }
                  </td>
                </tr>
              } @empty {
                <tr>
                  <td class="td-sc py-12 text-center text-muted" colspan="6">
                    {{ users.isLoading() ? 'Loading…' : 'No staff yet.' }}
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </div>
    } @else {
      <div class="grid gap-4 md:grid-cols-2">
        @for (r of roles.value() ?? []; track r.id) {
          <article class="card p-5">
            <div class="flex items-start justify-between gap-2">
              <div>
                <h2 class="text-base font-bold text-ink">{{ r.name }}</h2>
                <p class="mt-0.5 text-sm text-muted">{{ r.description || 'No description' }}</p>
              </div>
              @if (canWrite() && !r.is_protected) {
                <div class="flex gap-3 text-xs">
                  <button
                    type="button"
                    class="font-bold text-brand-500 hover:underline"
                    (click)="editRole(r)"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    class="font-semibold text-error hover:underline"
                    [disabled]="busy()"
                    (click)="deleteRole(r)"
                  >
                    Delete
                  </button>
                </div>
              }
            </div>
            <p class="mt-3">
              <span class="badge bg-surface-low text-muted">
                {{
                  r.permissions.includes('*')
                    ? 'All permissions'
                    : r.permissions.length + ' permissions'
                }}
              </span>
            </p>
          </article>
        }
      </div>
    }

    @if (userDraft(); as d) {
      <div
        class="fixed inset-0 z-40 flex justify-end bg-black/45 backdrop-blur-[1px]"
        (click)="userDraft.set(null)"
      >
        <form
          class="flex h-full w-full max-w-md flex-col bg-white shadow-2xl"
          role="dialog"
          aria-modal="true"
          (click)="$event.stopPropagation()"
          (submit)="$event.preventDefault(); saveUser(d)"
        >
          <header class="flex items-center justify-between border-b border-line/70 px-5 py-4">
            <h2 class="text-base font-bold text-ink">{{ d.id ? 'Edit staff' : 'Invite staff' }}</h2>
            <button
              type="button"
              class="rounded-md p-1 text-muted hover:bg-surface-low hover:text-ink"
              aria-label="Close"
              (click)="userDraft.set(null)"
            >
              <sca-icon name="close" [size]="18" />
            </button>
          </header>

          <div class="flex-1 space-y-4 overflow-y-auto p-5">
            @if (!d.id) {
              <label class="block">
                <span class="label">Email *</span>
                <input
                  class="input"
                  type="email"
                  autocomplete="off"
                  [value]="d.email"
                  (input)="patchUser({ email: $any($event.target).value })"
                />
              </label>
            }
            <label class="block">
              <span class="label">Full name *</span>
              <input
                class="input"
                [value]="d.full_name"
                (input)="patchUser({ full_name: $any($event.target).value })"
              />
            </label>
            <label class="block">
              <span class="label">
                {{ d.id ? 'New password (leave blank to keep)' : 'Temporary password *' }}
              </span>
              <input
                class="input"
                type="password"
                autocomplete="new-password"
                [value]="d.password"
                (input)="patchUser({ password: $any($event.target).value })"
              />
              <span class="mt-1 block text-xs text-muted">
                At least {{ minPassword }} characters.
              </span>
            </label>
            <fieldset class="space-y-2">
              <legend class="label">Roles *</legend>
              <div class="space-y-1.5 rounded-xl border border-line/70 bg-surface-low/40 p-3">
                @for (r of roles.value() ?? []; track r.id) {
                  <label class="flex cursor-pointer items-center gap-2 text-sm text-ink">
                    <input
                      type="checkbox"
                      class="h-4 w-4 rounded border-line accent-brand-500"
                      [checked]="d.role_ids.includes(r.id)"
                      (change)="toggleUserRole(r.id, $any($event.target).checked)"
                    />
                    <span>{{ r.name }}</span>
                  </label>
                }
              </div>
            </fieldset>
          </div>

          <footer class="flex justify-end gap-2 border-t border-line/70 bg-surface-low/40 px-5 py-4">
            <button type="button" class="btn-outline" (click)="userDraft.set(null)">Cancel</button>
            <button type="submit" class="btn-primary" [disabled]="busy()">Save</button>
          </footer>
        </form>
      </div>
    }

    @if (roleDraft(); as d) {
      <div
        class="fixed inset-0 z-40 flex justify-end bg-black/45 backdrop-blur-[1px]"
        (click)="roleDraft.set(null)"
      >
        <form
          class="flex h-full w-full max-w-lg flex-col bg-white shadow-2xl"
          role="dialog"
          aria-modal="true"
          (click)="$event.stopPropagation()"
          (submit)="$event.preventDefault(); saveRole(d)"
        >
          <header class="flex items-center justify-between border-b border-line/70 px-5 py-4">
            <h2 class="text-base font-bold text-ink">{{ d.id ? 'Edit role' : 'New role' }}</h2>
            <button
              type="button"
              class="rounded-md p-1 text-muted hover:bg-surface-low hover:text-ink"
              aria-label="Close"
              (click)="roleDraft.set(null)"
            >
              <sca-icon name="close" [size]="18" />
            </button>
          </header>

          <div class="flex-1 space-y-4 overflow-y-auto p-5">
            <label class="block">
              <span class="label">Name *</span>
              <input
                class="input"
                maxlength="50"
                [value]="d.name"
                (input)="patchRole({ name: $any($event.target).value })"
              />
            </label>
            <label class="block">
              <span class="label">Description</span>
              <input
                class="input"
                maxlength="200"
                [value]="d.description"
                (input)="patchRole({ description: $any($event.target).value })"
              />
            </label>
            <div class="space-y-3">
              @for (g of permissionGroups(); track g.group) {
                <fieldset class="rounded-xl border border-line/70 bg-surface-low/30 p-3">
                  <legend class="px-1 text-xs font-bold uppercase tracking-wider text-ink">
                    {{ g.group }}
                  </legend>
                  <div class="mt-1 flex flex-wrap gap-x-4 gap-y-2">
                    @for (c of g.codes; track c) {
                      <label class="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-ink">
                        <input
                          type="checkbox"
                          class="h-3.5 w-3.5 accent-brand-500"
                          [checked]="d.permissions.includes(c)"
                          (change)="togglePermission(c, $any($event.target).checked)"
                        />
                        <span>{{ c.split('.')[1] }}</span>
                      </label>
                    }
                  </div>
                </fieldset>
              }
            </div>
          </div>

          <footer class="flex justify-end gap-2 border-t border-line/70 bg-surface-low/40 px-5 py-4">
            <button type="button" class="btn-outline" (click)="roleDraft.set(null)">Cancel</button>
            <button type="submit" class="btn-primary" [disabled]="busy()">Save role</button>
          </footer>
        </form>
      </div>
    }
  `,
})
export class StaffPage {
  private readonly api = inject(StaffApi);
  private readonly auth = inject(AdminAuth);
  private readonly toasts = inject(Toasts);
  private readonly runner = actionRunner();

  protected readonly minPassword = MIN_PASSWORD;
  protected readonly busy = this.runner.busy;
  protected readonly canWrite = computed(() => this.auth.can('users.write'));
  protected readonly me = computed(() => this.auth.user()?.id ?? null);
  protected readonly tab = signal<'users' | 'roles'>('users');

  protected readonly users = rxResource({
    stream: () => this.api.users().pipe(map((r) => r.items)),
  });
  protected readonly roles = rxResource({ stream: () => this.api.roles() });
  private readonly permissions = rxResource({ stream: () => this.api.permissions() });
  protected readonly permissionGroups = computed(() =>
    groupPermissions(this.permissions.value() ?? []),
  );

  protected readonly userDraft = signal<UserDraft | null>(null);
  protected readonly roleDraft = signal<RoleDraft | null>(null);

  protected closeDrawers(): void {
    this.userDraft.set(null);
    this.roleDraft.set(null);
  }

  protected roleNames(u: StaffMember): string {
    return u.roles.map((r) => r.name).join(', ') || '—';
  }

  protected editUser(u: StaffMember | null): void {
    this.userDraft.set({
      id: u?.id ?? null,
      email: u?.email ?? '',
      full_name: u?.full_name ?? '',
      password: '',
      role_ids: u?.roles.map((r) => r.id) ?? [],
    });
  }

  protected patchUser(patch: Partial<UserDraft>): void {
    this.userDraft.update((d) => (d ? { ...d, ...patch } : d));
  }

  protected toggleUserRole(id: number, checked: boolean): void {
    const ids = this.userDraft()?.role_ids ?? [];
    this.patchUser({ role_ids: checked ? [...ids, id] : ids.filter((x) => x !== id) });
  }

  protected async saveUser(d: UserDraft): Promise<void> {
    const name = d.full_name.trim();
    const email = d.email.trim().toLowerCase();
    if (!name || !d.role_ids.length || (!d.id && !EMAIL_PATTERN.test(email))) {
      this.toasts.error('Name, a valid email and at least one role are required.');
      return;
    }
    if ((!d.id || d.password) && d.password.length < MIN_PASSWORD) {
      this.toasts.error(`Password must be at least ${MIN_PASSWORD} characters.`);
      return;
    }
    const roleIds = [...d.role_ids];
    const ok = await this.runner.run(
      () =>
        firstValueFrom(
          d.id
            ? this.api.updateUser(d.id, {
                full_name: name,
                role_ids: roleIds,
                ...(d.password ? { password: d.password } : {}),
              })
            : this.api.createUser({
                email,
                password: d.password,
                full_name: name,
                role_ids: roleIds,
              }),
        ),
      'Staff saved',
    );
    if (ok) {
      this.userDraft.set(null);
      this.users.reload();
    }
  }

  protected async toggleBlock(u: StaffMember): Promise<void> {
    const status = u.status === 'active' ? 'blocked' : 'active';
    if (status === 'blocked' && !confirm(`Block ${u.email}? They will be signed out.`)) return;
    if (
      await this.runner.run(() => firstValueFrom(this.api.updateUser(u.id, { status })), 'Updated')
    )
      this.users.reload();
  }

  protected editRole(r: Role | null): void {
    this.roleDraft.set({
      id: r?.id ?? null,
      name: r?.name ?? '',
      description: r?.description ?? '',
      permissions: r?.permissions ?? [],
    });
  }

  protected patchRole(patch: Partial<RoleDraft>): void {
    this.roleDraft.update((d) => (d ? { ...d, ...patch } : d));
  }

  protected togglePermission(code: string, checked: boolean): void {
    const list = this.roleDraft()?.permissions ?? [];
    this.patchRole({ permissions: checked ? [...list, code] : list.filter((c) => c !== code) });
  }

  protected async saveRole(d: RoleDraft): Promise<void> {
    const name = d.name.trim();
    if (!name) {
      this.toasts.error('Role name is required.');
      return;
    }
    const body = {
      name,
      description: d.description.trim() || null,
      permissions: [...d.permissions],
    };
    const ok = await this.runner.run(
      () => firstValueFrom(d.id ? this.api.updateRole(d.id, body) : this.api.createRole(body)),
      'Role saved',
    );
    if (ok) {
      this.roleDraft.set(null);
      this.roles.reload();
    }
  }

  protected async deleteRole(r: Role): Promise<void> {
    if (!confirm(`Delete role "${r.name}"?`)) return;
    if (await this.runner.run(() => firstValueFrom(this.api.deleteRole(r.id)), 'Role deleted'))
      this.roles.reload();
  }
}
