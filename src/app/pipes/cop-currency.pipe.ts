import { Pipe, PipeTransform } from '@angular/core';

// Standalone: lo usan la portada (AppModule) y la ficha de producto (módulo diferido).
@Pipe({ name: 'copCurrency', standalone: true })
export class CopCurrencyPipe implements PipeTransform {
  transform(value: number): string {
    if (value == null) return '';
    return '$ ' + value.toLocaleString('es-CO') + ' COP';
  }
}
