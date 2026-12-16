import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { MyprofileComponent } from './myprofile/myprofile.component';

const routes: Routes = [

  { path: '', component: MyprofileComponent },
  // Carga diferida: la ficha de producto y el resultado de pago (formularios reactivos,
  // calendario, pago) no forman parte del bundle inicial de la portada.
  // ⚠ Si cambian estas rutas, actualiza también nginx.conf (ver test:agents).
  { path: 'producto/:id', loadChildren: () => import('./product-detail/product-detail.module').then(m => m.ProductDetailModule) },
  { path: 'pago-resultado', loadChildren: () => import('./payment-result/payment-result.module').then(m => m.PaymentResultModule) },
  { path: '**', redirectTo: '' }

];

@NgModule({
  imports: [RouterModule.forRoot(routes, {
    scrollPositionRestoration: 'enabled',
    anchorScrolling: 'enabled'
  })],
  exports: [RouterModule]
})
export class AppRoutingModule { }
