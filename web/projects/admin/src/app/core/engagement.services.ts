import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, throwError } from 'rxjs';

import { API_BASE, Api, ApiFailure } from '@shecozy/core/api';
import { Paged } from '@shecozy/core/api.types';
import { filenameFromDisposition } from '../features/engagement/engagement.logic';
import { BroadcastInput } from '../features/engagement/broadcast.logic';
import { PAGE_SIZE, Query } from './admin.services';
import {
  AdminQuestion,
  AffiliateApplication,
  AuditLogEntry,
  BroadcastResult,
  NewsletterSubscriber,
  ReindexResult,
} from './engagement.types';

@Injectable({ providedIn: 'root' })
export class QuestionsApi {
  private readonly api = inject(Api);

  list(query: Query): Observable<Paged<AdminQuestion[]>> {
    return this.api.getPaged('/admin/questions', { ...query, limit: PAGE_SIZE });
  }

  moderate(
    id: number,
    body: { answer?: string; status?: 'pending' | 'published' | 'rejected' },
  ): Observable<AdminQuestion> {
    return this.api.patch(`/admin/questions/${id}`, body);
  }
}

@Injectable({ providedIn: 'root' })
export class AffiliatesApi {
  private readonly api = inject(Api);

  list(query: Query): Observable<Paged<AffiliateApplication[]>> {
    return this.api.getPaged('/admin/affiliates', { ...query, limit: PAGE_SIZE });
  }

  approve(id: number, commissionPercent: number | null): Observable<AffiliateApplication> {
    const body = commissionPercent === null ? {} : { commission_percent: commissionPercent };
    return this.api.post(`/admin/affiliates/${id}/approve`, body);
  }

  reject(id: number): Observable<AffiliateApplication> {
    return this.api.post(`/admin/affiliates/${id}/reject`, {});
  }
}

export interface DownloadedFile {
  blob: Blob;
  filename: string;
}

const NEWSLETTER_CSV = 'newsletter-subscribers.csv';

@Injectable({ providedIn: 'root' })
export class NewsletterApi {
  private readonly api = inject(Api);
  private readonly http = inject(HttpClient);

  list(query: Query): Observable<Paged<NewsletterSubscriber[]>> {
    return this.api.getPaged('/admin/newsletter', { ...query, limit: PAGE_SIZE });
  }

  /** CSV stream (not the JSON envelope), so HttpClient is used directly; the interceptor adds auth. */
  exportCsv(): Observable<DownloadedFile> {
    return this.http
      .get(`${API_BASE}/admin/newsletter/export`, { responseType: 'blob', observe: 'response' })
      .pipe(
        map((res) => ({
          blob: res.body ?? new Blob([], { type: 'text/csv' }),
          filename: filenameFromDisposition(res.headers.get('Content-Disposition'), NEWSLETTER_CSV),
        })),
        catchError((err: { status?: number }) =>
          throwError(
            () =>
              new ApiFailure(
                'EXPORT_FAILED',
                err.status === 403
                  ? "You don't have permission to export subscribers."
                  : 'Could not export subscribers. Please try again.',
                err.status ?? 0,
              ),
          ),
        ),
      );
  }
}

@Injectable({ providedIn: 'root' })
export class NotificationsAdminApi {
  private readonly api = inject(Api);

  broadcast(body: BroadcastInput): Observable<BroadcastResult> {
    return this.api.post('/admin/notifications/broadcast', body);
  }
}

@Injectable({ providedIn: 'root' })
export class AuditApi {
  private readonly api = inject(Api);

  list(query: Query): Observable<Paged<AuditLogEntry[]>> {
    return this.api.getPaged('/admin/audit-logs', query);
  }
}

@Injectable({ providedIn: 'root' })
export class SearchIndexApi {
  private readonly api = inject(Api);

  reindex(): Observable<ReindexResult> {
    return this.api.post('/admin/search/reindex', {});
  }
}
