import { Injectable } from '@nestjs/common';
import { Subject } from 'rxjs';
import { filter } from 'rxjs/operators';

export interface DomainEvent<T = unknown> {
  type: string;
  tenantId: string;
  entityType: string;
  entityId: string;
  actorId?: string;
  payload?: T;
  occurredAt: Date;
}

/**
 * Lightweight in-process domain event bus. Used to decouple business services
 * from side effects such as inventory updates and notifications.
 */
@Injectable()
export class EventBusService {
  private readonly subject = new Subject<DomainEvent>();

  emit<T>(event: Omit<DomainEvent<T>, 'occurredAt'>): void {
    this.subject.next({ ...event, occurredAt: new Date() } as DomainEvent);
  }

  on(type: string, handler: (event: DomainEvent) => void): () => void {
    const subscription = this.subject
      .pipe(filter((event) => event.type === type))
      .subscribe(handler);
    return () => subscription.unsubscribe();
  }

  onAny(handler: (event: DomainEvent) => void): () => void {
    const subscription = this.subject.subscribe(handler);
    return () => subscription.unsubscribe();
  }
}
