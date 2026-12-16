import { DOCUMENT } from '@angular/common';
import { Inject, Injectable, OnDestroy } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { NavigationEnd, Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { filter } from 'rxjs/operators';

/** Origen público del sitio. Debe coincidir con el canonical de src/index.html. */
export const SITE_ORIGIN = 'https://bien-estarcol.com';

/** Metadatos que cambian según la ruta activa. */
export interface PageMeta {
  title: string;
  description: string;
  /** Valor de <meta name="robots">. Por defecto, indexable. */
  robots?: string;
}

/** Nombre de la marca, tal como aparece en el título principal de la portada. */
export const BRAND_NAME = 'Bienestar';

/** Título ≤ 60 caracteres (≈580px) y descripción ≤ 155 caracteres (≈990px): así no se truncan en Google. */
export const DEFAULT_META: PageMeta = {
  title: `Psicólogos Online y en Bogotá | ${BRAND_NAME}`,
  description:
    `${BRAND_NAME}: equipo de psicólogos clínicos con la supervisión de Natalia Güechá. ` +
    'Terapia individual y de pareja, virtual o presencial en Bogotá.',
};

/** Metadatos por primer segmento de la URL (ver app-routing.module.ts). */
export const ROUTE_META: Record<string, PageMeta> = {
  '': DEFAULT_META,
  producto: {
    title: `Servicio de psicología | ${BRAND_NAME}`,
    description:
      'Sesión virtual con agenda y pago en línea, o presencial en Bogotá agendando por WhatsApp. ' +
      'Qué incluye, precio en COP y psicólogo que te atiende.',
  },
  'pago-resultado': {
    title: `Resultado del pago | ${BRAND_NAME}`,
    description: `Confirmación de la transacción realizada en el sitio de ${BRAND_NAME}.`,
    robots: 'noindex, nofollow',
  },
};

/** Atributo que marca los bloques JSON-LD que añade una página dinámica (se retiran al navegar). */
export const DYNAMIC_JSONLD_ATTR = 'data-seo-dynamic';

/**
 * Mantiene canonical, og:url, título y descripción sincronizados con la ruta
 * activa. El HTML estático de src/index.html ya trae los valores de la portada;
 * este servicio los corrige al navegar dentro de la SPA, que es donde un
 * rastreador con JavaScript vería un canonical equivocado.
 */
@Injectable({ providedIn: 'root' })
export class SeoService implements OnDestroy {

  private subscription?: Subscription;

  constructor(
    private router: Router,
    private titleService: Title,
    private meta: Meta,
    @Inject(DOCUMENT) private document: Document,
  ) { }

  /** Aplica los metadatos de la ruta actual y los actualiza en cada navegación. */
  start(): void {
    if (this.subscription) return;

    this.apply(this.router.url);
    this.subscription = this.router.events
      .pipe(filter((event): event is NavigationEnd => event instanceof NavigationEnd))
      .subscribe(event => this.apply(event.urlAfterRedirects));
  }

  ngOnDestroy(): void {
    this.subscription?.unsubscribe();
    this.subscription = undefined;
  }

  /** URL canónica absoluta de una ruta del router: sin query, hash ni barra final. */
  canonicalUrlFor(url: string): string {
    const path = url.split('#')[0].split('?')[0];
    const clean = path === '/' ? '/' : path.replace(/\/+$/, '');
    return `${SITE_ORIGIN}${clean.startsWith('/') ? clean : `/${clean}`}`;
  }

  /** Primer segmento de la ruta, que es lo que decide los metadatos. */
  private segmentOf(url: string): string {
    return url.split('#')[0].split('?')[0].split('/').filter(Boolean)[0] ?? '';
  }

  /**
   * Sobrescribe título y descripción de la página actual con datos que llegan
   * después de navegar (p. ej. la ficha de un servicio cargada desde la API).
   */
  setPageMeta(page: PageMeta): void {
    this.titleService.setTitle(page.title);
    this.meta.updateTag({ name: 'description', content: page.description });
    this.meta.updateTag({ property: 'og:title', content: page.title });
    this.meta.updateTag({ property: 'og:description', content: page.description });
    if (page.robots) {
      this.meta.updateTag({ name: 'robots', content: page.robots });
    }
  }

  /** Publica (o reemplaza) un bloque JSON-LD propio de la página actual. */
  setStructuredData(id: string, data: object): void {
    const head = this.document.head;
    let script = head.querySelector<HTMLScriptElement>(`script[${DYNAMIC_JSONLD_ATTR}="${id}"]`);
    if (!script) {
      script = this.document.createElement('script');
      script.type = 'application/ld+json';
      script.setAttribute(DYNAMIC_JSONLD_ATTR, id);
      head.appendChild(script);
    }
    script.textContent = JSON.stringify(data);
  }

  /** Retira los bloques JSON-LD dinámicos (al salir de la página que los añadió). */
  clearStructuredData(): void {
    this.document.head
      .querySelectorAll(`script[${DYNAMIC_JSONLD_ATTR}]`)
      .forEach(script => script.remove());
  }

  private apply(url: string): void {
    const canonical = this.canonicalUrlFor(url);
    const page = ROUTE_META[this.segmentOf(url)] ?? DEFAULT_META;

    this.clearStructuredData();
    this.setCanonical(canonical);
    this.titleService.setTitle(page.title);
    this.meta.updateTag({ name: 'description', content: page.description });
    this.meta.updateTag({
      name: 'robots',
      content: page.robots ?? 'index, follow, max-image-preview:large, max-snippet:-1',
    });
    this.meta.updateTag({ property: 'og:url', content: canonical });
    this.meta.updateTag({ property: 'og:title', content: page.title });
    this.meta.updateTag({ property: 'og:description', content: page.description });
  }

  private setCanonical(href: string): void {
    const head = this.document.head;
    let link = head.querySelector<HTMLLinkElement>('link[rel="canonical"]');

    if (!link) {
      link = this.document.createElement('link');
      link.setAttribute('rel', 'canonical');
      head.appendChild(link);
    }

    link.setAttribute('href', href);
  }
}
