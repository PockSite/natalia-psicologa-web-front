import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';

import { PaymentResultComponent } from './payment-result.component';

/** Resultado del pago (/pago-resultado), cargado bajo demanda desde app-routing.module.ts. */
@NgModule({
  declarations: [PaymentResultComponent],
  imports: [
    CommonModule,
    RouterModule.forChild([{ path: '', component: PaymentResultComponent }]),
  ],
})
export class PaymentResultModule { }
