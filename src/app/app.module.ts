import { NgModule } from '@angular/core';
import { BrowserModule } from '@angular/platform-browser';
import { BrowserAnimationsModule } from '@angular/platform-browser/animations';
import { CommonModule } from '@angular/common';
import { HttpClientModule } from '@angular/common/http';
import { FormsModule } from '@angular/forms';

import { AppRoutingModule } from './app-routing.module';
import { AppComponent } from './app.component';
import { FooterComponent } from './footer/footer.component';
import { HeaderComponent } from './header/header.component';
import { MyprofileComponent } from './myprofile/myprofile.component';
import { HeaderTopComponent } from './header-top/header-top.component';
import { HabilidadesComponent } from './habilidades/habilidades.component';
import { AboutmeComponent } from './aboutme/aboutme.component';
import { CursosComponent } from './cursos/cursos.component';
import { ProjectsComponent } from './projects/projects.component';
import { ExperiencesComponent } from './experiences/experiences.component';
import { TechComponent } from './tech/tech.component';
import { ContactComponent } from './contact/contact.component';
import { ChatbotComponent } from './chatbot/chatbot.component';
import { CopCurrencyPipe } from './pipes/cop-currency.pipe';
import { PsychologistsSectionComponent } from './psychologists-section/psychologists-section.component';
import { FaqComponent } from './faq/faq.component';
import { RevealOnScrollDirective } from './directives/reveal-on-scroll.directive';
import { LineWavesComponent } from './line-waves/line-waves.component';


@NgModule({
  declarations: [
    AppComponent,
    FooterComponent,
    HeaderComponent,
    MyprofileComponent,
    HeaderTopComponent,
    HabilidadesComponent,
    AboutmeComponent,
    CursosComponent,
    ProjectsComponent,
    ExperiencesComponent,
    TechComponent,
    ContactComponent,
    ChatbotComponent,
    PsychologistsSectionComponent,
    FaqComponent,
    RevealOnScrollDirective,
    LineWavesComponent,
  ],
  imports: [
    BrowserModule,
    AppRoutingModule,
    CommonModule,
    HttpClientModule,
    FormsModule,
    BrowserAnimationsModule,
    CopCurrencyPipe
  ],
  providers: [],
  bootstrap: [AppComponent]
})
export class AppModule { }
