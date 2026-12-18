import { ComponentFixture, TestBed } from '@angular/core/testing';

import { LineWavesComponent } from './line-waves.component';

describe('LineWavesComponent', () => {
  let fixture: ComponentFixture<LineWavesComponent>;

  beforeEach(() => {
    TestBed.configureTestingModule({ declarations: [LineWavesComponent] });
    fixture = TestBed.createComponent(LineWavesComponent);
  });

  afterEach(() => fixture.destroy());

  it('se crea con un canvas decorativo', () => {
    fixture.detectChanges();
    const canvas: HTMLCanvasElement | null = fixture.nativeElement.querySelector('canvas');
    expect(canvas).toBeTruthy();
    expect(canvas?.getAttribute('aria-hidden')).toBe('true');
  });

  it('acepta colores como variables CSS sin romperse', () => {
    document.documentElement.style.setProperty('--test-line-color', '#8b4e5d');
    fixture.componentInstance.color1 = 'var(--test-line-color)';
    fixture.componentInstance.ngOnChanges();
    fixture.detectChanges();
    expect(fixture.componentInstance).toBeTruthy();
    document.documentElement.style.removeProperty('--test-line-color');
  });

  it('libera los recursos al destruirse aunque el arranque siga pendiente', () => {
    fixture.detectChanges();
    expect(() => fixture.destroy()).not.toThrow();
  });
});
