import { Component, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';

import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzResultModule } from 'ng-zorro-antd/result';

/**
 * Where the backend sends the buyer after SSLCommerz. The backend only
 * redirects to "success" after it has verified the payment with the gateway,
 * so this page shows the outcome and nothing here grants anything.
 * "processing" means the payment was verified but the membership could not be issued yet.
 */
type Outcome = 'success' | 'processing' | 'failed' | 'cancelled';

@Component({
  selector: 'app-membership-payment-result',
  imports: [RouterLink, NzButtonModule, NzResultModule],
  templateUrl: './membership-payment-result.html',
  styles: `
    :host { display: flex; align-items: center; justify-content: center; min-height: 60vh; padding: 40px 16px; }
    .ref { margin: 16px 0 0; font-size: 0.8125rem; color: #868e96; overflow-wrap: anywhere; }
    [nz-button] { margin: 4px; }
  `,
})
export class MembershipPaymentResult {
  private route = inject(ActivatedRoute);

  outcome: Outcome = this.route.snapshot.data['outcome'];
  tranId = this.route.snapshot.queryParamMap.get('tran_id');
}
