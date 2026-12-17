import { Component, signal, inject } from '@angular/core';
import { ReactiveFormsModule, FormGroup, FormControl, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { NzFormModule }    from 'ng-zorro-antd/form';
import { NzInputModule }   from 'ng-zorro-antd/input';
import { NzButtonModule }  from 'ng-zorro-antd/button';
import { NzIconModule }    from 'ng-zorro-antd/icon';
import { NzSelectModule }  from 'ng-zorro-antd/select';
import { NzMessageService } from 'ng-zorro-antd/message';

import { ApiService } from '../../core/services/api.service';

@Component({
  selector: 'app-contact',
  imports: [
    ReactiveFormsModule, RouterLink,
    NzFormModule, NzInputModule, NzButtonModule, NzIconModule, NzSelectModule,
  ],
  templateUrl: './contact.html',
  styleUrl:    './contact.less',
})
export class Contact {
  private msg = inject(NzMessageService);
  private api = inject(ApiService);

  readonly submitting = signal(false);
  readonly submitted  = signal(false);

  readonly subjects = [
    'General Inquiry',
    'Vendor Registration',
    'Product Support',
    'Event Information',
    'Partnership Opportunity',
    'Media & Press',
    'Other',
  ];

  readonly contactInfo = [
    { icon: 'environment',  label: 'Address',      value: 'Level 4, lily pond center, 3 rk mission road Dhaka 1203, Bangladesh' },
    { icon: 'phone',        label: 'Phone',        value: '+880-1324-717935' },
    { icon: 'mail',         label: 'Email',        value: 'contact@najus-msme.com' },
    { icon: 'clock-circle', label: 'Office Hours', value: 'Sun – Thu: 9 AM – 6 PM (BST)' },
  ];

  readonly form = new FormGroup({
    name:    new FormControl('', [Validators.required, Validators.minLength(2)]),
    email:   new FormControl('', [Validators.required, Validators.email]),
    subject: new FormControl('', Validators.required),
    message: new FormControl('', [Validators.required, Validators.minLength(20)]),
  });

  submit() {
    if (this.form.invalid) {
      Object.values(this.form.controls).forEach(c => {
        c.markAsDirty();
        c.updateValueAndValidity();
      });
      return;
    }
    this.submitting.set(true);
    const v = this.form.value;
    this.api.submitContact({
      name:    v.name!,
      email:   v.email!,
      subject: v.subject!,
      message: v.message!,
    }).subscribe({
      next: res => {
        this.submitting.set(false);
        this.submitted.set(true);
        this.form.reset();
        this.msg.success(res.message);
      },
      error: err => {
        this.submitting.set(false);
        this.msg.error(err.error?.message ?? 'Failed to send your message. Please try again.');
      },
    });
  }

  sendAnother() {
    this.submitted.set(false);
  }
}
