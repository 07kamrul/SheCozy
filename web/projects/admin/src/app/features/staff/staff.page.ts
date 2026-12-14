import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { firstValueFrom, map } from 'rxjs';

import { Toasts } from '@shecozy/core/toasts';
import { AdminAuth } from '../../core/admin-auth';
import { StaffApi } from '../../core/admin.services';
import { Role, StaffMember } from '../../core/admin.types';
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
  imports: [DatePipe, StatusBadgeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
      <h1 class="text-xl font-bold">Staff &amp; roles</h1>
      <div class="flex gap-1">
        <button
          class="rounded-full px-3 py-1 text-sm"
          [class]="tab() === 'users' ? 'bg-ink text-white' : 'border border-line bg-white'"
          (click)="tab.set('users')"
        >
          Users
        </button>
        <button
          class="rounded-full px-3 py-1 text-sm"
          [class]="tab() === 'roles' ? 'bg-ink text-white' : 'border border-line bg-white'"
          (click)="tab.set('roles')"
        >
          Roles
        </button>
      </div>
    </div>

    @if (tab() === 'users') {
      @if (canWrite()) {
        <button class="btn-primary mb-3" (click)="editUser(null)">+ Invite staff</button>
      }
      <div class="card overflow-x-auto">
        <table class="w-full">
          <thead>
            <tr>
              <th class="th-sc">Name</th>
              <th class="th-sc">Email</th>
              <th class="th-sc">Roles</th>
              <th class="th-sc">Last login</th>
              <th class="th-sc">Status</th>
              <th class="th-sc"></th>
            </tr>
          </thead>
          <tbody>
            @for (u of users.value() ?? []; track u.id) {
              <tr>
                <td class="td-sc font-semibold">{{ u.full_name ?? '—' }}</td>
                <td class="td-sc">{{ u.email }}</td>
                <td class="td-sc">{{ roleNames(u) }}</td>
                <td class="td-sc">
                  {{ u.last_login_at ? (u.last_login_at | date: 'd MMM, h:mm a') : 'never' }}
                </td>
                <td class="td-sc"><sca-status [value]="u.status" /></td>
                <td class="td-sc whitespace-nowrap text-right">
                  @if (canWrite() && u.id !== me()) {
                    <button
                      class="font-semibold text-brand-600 hover:underline"
                      (click)="editUser(u)"
                    >
                      Edit
                    </button>
                    ·
                    <button
                      class="hover:underline"
                      [class.text-red-600]="u.status === 'active'"
                      [disabled]="busy()"
                      (click)="toggleBlock(u)"
                    >
                      {{ u.status === 'active' ? 'Block' : 'Unblock' }}
                    </button>
                  }
                </td>
              </tr>
            } @empty {
              <tr>
                <td class="td-sc py-8 text-center text-muted" colspan="6">
                  {{ users.isLoading() ? 'Loading…' : 'No staff yet.' }}
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    } @else {
      @if (canWrite()) {
        <button class="btn-primary mb-3" (click)="editRole(null)">+ New role</button>
      }
      <div class="grid gap-3 md:grid-cols-2">
        @for (r of roles.value() ?? []; track r.id) {
          <article class="card p-4">
            <div class="flex items-start justify-between gap-2">
              <div>
                <h2 class="font-bold">{{ r.name }}</h2>
                <p class="text-sm text-muted">{{ r.description }}</p>
              </div>
              @if (canWrite() && !r.is_protected) {
                <div class="flex gap-2 text-sm">
                  <button
                    class="font-semibold text-brand-600 hover:underline"
                    (click)="editRole(r)"
                  >
                    Edit
                  </button>
                  <button
                    class="text-red-600 hover:underline"
                    [disabled]="busy()"
                    (click)="deleteRole(r)"
                  >
                    Delete
                  </button>
                </div>
              }
            </div>
            <p class="mt-2 text-xs text-muted">
              {{
                r.permissions.includes('*')
                  ? 'All permissions'
                  : r.permissions.length + ' permissions'
              }}
            </p>
          </article>
        }
      </div>
    }

    @if (userDraft(); as d) {
      <div class="fixed inset-0 z-40 flex justify-end bg-black/30" (click)="userDraft.set(null)">
        <form
          class="h-full w-full max-w-md space-y-3 overflow-y-auto bg-white p-5"
          role="dialog"
          aria-modal="true"
          (click)="$event.stopPropagation()"
          (submit)="$event.preventDefault(); saveUser(d)"
        >
          <h2 class="font-bold">{{ d.id ? 'Edit staff' : 'Invite staff' }}</h2>
          @if (!d.id) {
            <label class="block"
              ><span class="label">Email *</span
              ><input
                class="input"
                type="email"
                autocomplete="off"
                [value]="d.email"
                (input)="patchUser({ email: $any($event.target).value })"
            /></label>
          }
          <label class="block"
            ><span class="label">Full name *</span
            ><input
              class="input"
              [value]="d.full_name"
              (input)="patchUser({ full_name: $any($event.target).value })"
          /></label>
          <label class="block"
            ><span class="label">{{
              d.id ? 'New password (leave blank to keep)' : 'Temporary password *'
            }}</span>
            <input
              class="input"
              type="password"
              autocomplete="new-password"
              [value]="d.password"
              (input)="patchUser({ password: $any($event.target).value })"
            />
            <span class="text-xs text-muted">At least {{ minPassword }} characters.</span></label
          >
          <fieldset>
            <legend class="label">Roles *</legend>
            @for (r of roles.value() ?? []; track r.id) {
              <label class="flex items-center gap-2 text-sm"
                ><input
                  type="checkbox"
                  class="accent-brand-500"
                  [checked]="d.role_ids.includes(r.id)"
                  (change)="toggleUserRole(r.id, $any($event.target).checked)"
                />
                {{ r.name }}</label
              >
            }
          </fieldset>
          <div class="flex gap-2">
            <button class="btn-primary" [disabled]="busy()">Save</button
            ><button type="button" class="btn-outline" (click)="userDraft.set(null)">Cancel</button>
          </div>
        </form>
      </div>
    }

    @if (roleDraft(); as d) {
      <div class="fixed inset-0 z-40 flex justify-end bg-black/30" (click)="roleDraft.set(null)">
        <form
          class="h-full w-full max-w-lg space-y-3 overflow-y-auto bg-white p-5"
          role="dialog"
          aria-modal="true"
          (click)="$event.stopPropagation()"
          (submit)="$event.preventDefault(); saveRole(d)"
        >
          <h2 class="font-bold">{{ d.id ? 'Edit role' : 'New role' }}</h2>
          <label class="block"
            ><span class="label">Name *</span
            ><input
              class="input"
              maxlength="50"
              [value]="d.name"
              (input)="patchRole({ name: $any($event.target).value })"
          /></label>
          <label class="block"
            ><span class="label">Description</span
            ><input
              class="input"
              maxlength="200"
              [value]="d.description"
              (input)="patchRole({ description: $any($event.target).value })"
          /></label>
          @for (g of permissionGroups(); track g.group) {
            <fieldset class="rounded border border-line p-2">
              <legend class="px-1 text-sm font-semibold capitalize">{{ g.group }}</legend>
              <div class="flex flex-wrap gap-x-4 gap-y-1">
                @for (c of g.codes; track c) {
                  <label class="flex items-center gap-1.5 text-sm"
                    ><input
                      type="checkbox"
                      class="accent-brand-500"
                      [checked]="d.permissions.includes(c)"
                      (change)="togglePermission(c, $any($event.target).checked)"
                    />
                    {{ c.split('.')[1] }}</label
                  >
                }
              </div>
            </fieldset>
          }
          <div class="flex gap-2">
            <button class="btn-primary" [disabled]="busy()">Save role</button
            ><button type="button" class="btn-outline" (click)="roleDraft.set(null)">Cancel</button>
          </div>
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
