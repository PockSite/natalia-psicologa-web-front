import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';

import { ProductDetailComponent } from './product-detail.component';
import { CopCurrencyPipe } from '../pipes/cop-currency.pipe';
import { CountryFlagPipe } from '../pipes/country-flag.pipe';

/**
 * Ficha de producto (/producto/:id), cargada bajo demanda desde app-routing.module.ts.
 * La ruta hija vacía hereda el parámetro :id de la ruta padre.
 */
@NgModule({
  declarations: [ProductDetailComponent],
  imports: [
    CommonModule,
    ReactiveFormsModule,
    CopCurrencyPipe,
    CountryFlagPipe,
    RouterModule.forChild([{ path: '', component: ProductDetailComponent }]),
  ],
})
export class ProductDetailModule { }
