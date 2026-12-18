import { Component } from '@angular/core';
import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { Meta, Title } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { RouterTestingModule } from '@angular/router/testing';

import { BRAND_NAME, DEFAULT_META, DYNAMIC_JSONLD_ATTR, ROUTE_META, SITE_ORIGIN, SeoService } from './seo.service';

@Component({ template: '' })
class StubComponent { }

describe('SeoService', () => {

  let service: SeoService;
  let router: Router;

  const canonicalHref = () =>
    document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.getAttribute('href');

  const metaContent = (selector: string) =>
    TestBed.inject(Meta).getTag(selector)?.content;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [
        RouterTestingModule.withRoutes([
          { path: '', component: StubComponent },
          { path: 'producto/:id', component: StubComponent },
          { path: 'pago-resultado', component: StubComponent },
        ]),
      ],
      declarations: [StubComponent],
    });

    service = TestBed.inject(SeoService);
    router = TestBed.inject(Router);
  });

  afterEach(() => {
    service.ngOnDestroy();
    service.clearStructuredData();
    document.head.querySelectorAll('link[rel="canonical"]').forEach(el => el.remove());
    const meta = TestBed.inject(Meta);
    ['name="description"', 'name="robots"', 'property="og:url"', 'property="og:title"',
      'property="og:description"'].forEach(selector => meta.removeTag(selector));
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  describe('canonicalUrlFor', () => {

    it('keeps the root path as a single slash', () => {
      expect(service.canonicalUrlFor('/')).toBe(`${SITE_ORIGIN}/`);
    });

    it('drops the query string and the fragment', () => {
      expect(service.canonicalUrlFor('/producto/42?ref=ig#agenda'))
        .toBe(`${SITE_ORIGIN}/producto/42`);
    });

    it('drops a trailing slash', () => {
      expect(service.canonicalUrlFor('/pago-resultado/')).toBe(`${SITE_ORIGIN}/pago-resultado`);
    });
  });

  describe('route metadata', () => {

    const pages = Object.entries(ROUTE_META);

    it('keeps every title within 60 characters so Google does not truncate it', () => {
      pages.forEach(([segment, page]) =>
        expect(page.title.length).withContext(`title of "${segment}"`).toBeLessThanOrEqual(60));
    });

    it('keeps every description within 155 characters', () => {
      pages.forEach(([segment, page]) =>
        expect(page.description.length).withContext(`description of "${segment}"`).toBeLessThanOrEqual(155));
    });

    it('names the brand in every title', () => {
      pages.forEach(([segment, page]) =>
        expect(page.title).withContext(`title of "${segment}"`).toContain(BRAND_NAME));
    });
  });

  describe('start', () => {

    it('writes the canonical link and og:url for the current route', () => {
      service.start();

      expect(canonicalHref()).toBe(`${SITE_ORIGIN}/`);
      expect(metaContent('property="og:url"')).toBe(`${SITE_ORIGIN}/`);
    });

    it('applies the default title and description on the home route', () => {
      service.start();

      expect(TestBed.inject(Title).getTitle()).toBe(DEFAULT_META.title);
      expect(metaContent('name="description"')).toBe(DEFAULT_META.description);
      expect(metaContent('property="og:title"')).toBe(DEFAULT_META.title);
    });

    it('reuses the existing canonical link instead of adding a second one', () => {
      const existing = document.createElement('link');
      existing.setAttribute('rel', 'canonical');
      existing.setAttribute('href', 'https://example.com/wrong');
      document.head.appendChild(existing);

      service.start();

      expect(document.head.querySelectorAll('link[rel="canonical"]').length).toBe(1);
      expect(canonicalHref()).toBe(`${SITE_ORIGIN}/`);
    });

    it('updates the metadata on navigation', fakeAsync(() => {
      service.start();

      router.navigateByUrl('/producto/42?ref=ig');
      tick();

      expect(canonicalHref()).toBe(`${SITE_ORIGIN}/producto/42`);
      expect(metaContent('property="og:url"')).toBe(`${SITE_ORIGIN}/producto/42`);
      expect(TestBed.inject(Title).getTitle()).toBe(ROUTE_META['producto'].title);
    }));

    it('marks the payment result route as noindex', fakeAsync(() => {
      service.start();

      router.navigateByUrl('/pago-resultado');
      tick();

      expect(metaContent('name="robots"')).toBe('noindex, nofollow');
    }));

    it('falls back to the default metadata on an unknown segment', fakeAsync(() => {
      service.start();

      router.navigateByUrl('/producto/42');
      tick();
      router.navigateByUrl('/');
      tick();

      expect(TestBed.inject(Title).getTitle()).toBe(DEFAULT_META.title);
      expect(metaContent('name="robots"')).toBe('index, follow, max-image-preview:large, max-snippet:-1');
    }));

    it('does not subscribe twice when started again', fakeAsync(() => {
      service.start();
      service.start();

      router.navigateByUrl('/pago-resultado');
      tick();

      expect(document.head.querySelectorAll('link[rel="canonical"]').length).toBe(1);
    }));
  });

  describe('páginas dinámicas (ficha de servicio)', () => {

    const dynamicScripts = () => document.head.querySelectorAll(`script[${DYNAMIC_JSONLD_ATTR}]`);

    it('sobrescribe título y descripción con los datos del servicio', () => {
      service.setPageMeta({ title: `Terapia de pareja | ${BRAND_NAME}`, description: 'Virtual o presencial en Bogotá.' });

      expect(TestBed.inject(Title).getTitle()).toBe(`Terapia de pareja | ${BRAND_NAME}`);
      expect(metaContent('name="description"')).toBe('Virtual o presencial en Bogotá.');
      expect(metaContent('property="og:title"')).toBe(`Terapia de pareja | ${BRAND_NAME}`);
    });

    it('publica un único bloque JSON-LD por id y lo reemplaza al actualizarlo', () => {
      service.setStructuredData('producto', { '@type': 'Service', name: 'A' });
      service.setStructuredData('producto', { '@type': 'Service', name: 'B' });

      expect(dynamicScripts().length).toBe(1);
      expect(JSON.parse(dynamicScripts()[0].textContent ?? '{}').name).toBe('B');
    });

    it('retira el JSON-LD dinámico al navegar a otra página', fakeAsync(() => {
      service.start();
      router.navigateByUrl('/producto/42');
      tick();
      service.setStructuredData('producto', { '@type': 'Service', name: 'A' });

      router.navigateByUrl('/');
      tick();

      expect(dynamicScripts().length).toBe(0);
    }));
  });
});
