import { DecimalPipe, NgTemplateOutlet } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';

import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzCheckboxModule } from 'ng-zorro-antd/checkbox';
import { NzFormModule } from 'ng-zorro-antd/form';
import { NzGridModule } from 'ng-zorro-antd/grid';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzStepsModule } from 'ng-zorro-antd/steps';

import { ApiService } from '../../core/services/api.service';

type PlanType = 'msme_basic' | 'msme_pro' | 'msme_leader';

interface MsmePlan {
  type: PlanType;
  name: string;
  /** Short name used in the "All <tier> features" groups */
  tier: string;
  tagline: string;
  price: number;
  icon: string;
  badge?: string;
  /** Plan types whose features are bundled in; their bullets are listed in full on this plan */
  includes: PlanType[];
  /** This tier's own features (inherited ones come from `includes`) */
  features: string[];
}

const PLANS: MsmePlan[] = [
  {
    type: 'msme_basic',
    name: 'MSME Basic',
    tier: 'Basic',
    tagline: 'Market Foundation',
    price: 5000,
    icon: 'shop',
    includes: [],
    features: [
      'Entrepreneurship access to najus-msme.com',
      'Promote your products & services by boosting',
      'Access to business seminars & workshops',
      'Membership Privilege Card',
      'Honorary certificate',
      'Networking access',
    ],
  },
  {
    type: 'msme_pro',
    name: 'MSME Pro',
    tier: 'Pro',
    tagline: 'Digital Dominance',
    price: 17500,
    icon: 'rocket',
    badge: 'Most Popular',
    includes: ['msme_basic'],
    features: [
      'Portfolio website with domain & hosting',
      'Full website & hosting',
      'Domain connection',
      'NAJUS MSME packaging 100 pcs',
      'Branded packaging',
      'Sell & reach more customers',
      'Expert guidance to grow your business',
      'Acquisition training',
    ],
  },
  {
    type: 'msme_leader',
    name: 'MSME Leader',
    tier: 'Leader',
    tagline: 'Ultimate Supremacy',
    price: 20000,
    icon: 'crown',
    badge: 'Premium',
    includes: ['msme_basic', 'msme_pro'],
    features: [
      'Personalized consultancy to become a market leader',
      'NAJUS MSME packaging 500 pcs',
      'Leadership networking events',
      'Dedicated business advisor',
      '1-on-1 premium advisor',
      'Executive forums',
      'Direct investor access',
      'Corporate synergy',
    ],
  },
];

@Component({
  selector: 'app-membership',
  imports: [
    DecimalPipe, NgTemplateOutlet, ReactiveFormsModule, RouterLink,
    NzAlertModule, NzButtonModule, NzCheckboxModule, NzFormModule,
    NzGridModule, NzIconModule, NzInputModule, NzStepsModule,
  ],
  templateUrl: './membership.html',
  styleUrl: './membership.less',
})
export class Membership implements OnInit {
  private api = inject(ApiService);
  private fb  = inject(FormBuilder);

  plans        = signal<MsmePlan[]>(PLANS);
  selectedType = signal<PlanType | null>(null);
  selectedPlan = computed(() => this.plans().find(p => p.type === this.selectedType()) ?? null);
  step         = signal<0 | 1>(0);
  /** null while the backend hasn't answered yet; nothing can be submitted until it says true */
  paymentsEnabled = signal<boolean | null>(null);
  loadFailed   = signal(false);
  submitting   = signal(false);
  errorMessage = signal('');

  form = this.fb.nonNullable.group({
    full_name:   ['', [Validators.required, Validators.maxLength(255)]],
    email:       ['', [Validators.required, Validators.email, Validators.maxLength(255)]],
    phone:       ['', [Validators.required, Validators.maxLength(20)]],
    address:     ['', Validators.maxLength(500)],
    city:        ['', Validators.maxLength(100)],
    country:     ['', Validators.maxLength(100)],
    agree_terms: [false, Validators.requiredTrue],
  });

  ngOnInit(): void {
    this.api.getMembershipPlans().subscribe({
      next: res => {
        // Show the price the backend will actually charge.
        this.plans.set(PLANS.map(p => ({
          ...p,
          price: res.plans.find(s => s.type === p.type)?.price ?? p.price,
        })));
        this.paymentsEnabled.set(res.paymentsEnabled === true);
      },
      error: () => {
        this.loadFailed.set(true);
        this.paymentsEnabled.set(false);
      },
    });
  }

  getPlan(type: PlanType): MsmePlan {
    return this.plans().find(p => p.type === type)!;
  }

  continueToForm(): void {
    if (!this.selectedPlan()) return;
    this.step.set(1);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  backToPlans(): void {
    this.step.set(0);
    this.errorMessage.set('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  submit(): void {
    const plan = this.selectedPlan();
    if (!plan || this.submitting() || this.paymentsEnabled() !== true) return;

    if (this.form.invalid) {
      Object.values(this.form.controls).forEach(c => {
        c.markAsDirty();
        c.updateValueAndValidity({ onlySelf: true });
      });
      return;
    }

    this.submitting.set(true);
    this.errorMessage.set('');

    this.api.purchaseMembership({ membership_type: plan.type, ...this.form.getRawValue() })
      .pipe(finalize(() => this.submitting.set(false)))
      .subscribe({
        next: res => window.location.assign(res.paymentUrl),
        error: (err: HttpErrorResponse) => {
          if (err.status === 503) {
            this.paymentsEnabled.set(false);
            return;
          }
          this.errorMessage.set(
            [422, 502].includes(err.status) && typeof err.error?.message === 'string'
              ? err.error.message
              : err.status === 429
                ? 'Too many attempts. Please wait a minute and try again.'
                : 'We could not submit your application. Please check your connection and try again.',
          );
        },
      });
  }
}
