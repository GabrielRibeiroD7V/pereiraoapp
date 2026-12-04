import {FinanceProvider} from '../crm/finance/FinanceProvider';
import type {FinanceRepository} from '../crm/finance/model';
import {AgendaProvider} from '../crm/agenda/AgendaProvider';
import type {AgendaRepository} from '../crm/agenda/model';
import {CrmProvider} from '../crm/CrmProvider';
import type {CrmRepository} from '../crm/model';
const CrmPage=lazy(()=>import('../crm/CrmPage').then(m=>({default:m.CrmPage})));
import {PushProvider} from '../push/PushProvider';
import {AccountSettingsPage,NotificationSettingsPage} from '../push/PushViews';
import{HoursProvider}from'../hours/HoursProvider';
import type{HoursRepository}from'../hours/model';
import '../offers/offers.scss';
import {OffersProvider} from '../offers/OffersProvider';
import type {OffersRepository} from '../offers/model';
const OffersPage=lazy(()=>import('../offers/OfferViews').then(m=>({default:m.OffersPage})));
const OfferPage=lazy(()=>import('../offers/OfferViews').then(m=>({default:m.OfferPage})));
import "../social/social.scss";
import { PresentationProvider } from "../presentation/PresentationProvider";
import type { PresentationRepository } from "../presentation/model";
import { lazy, Suspense, useEffect } from "react";
import { RouteBoundary } from "../components/RouteBoundary";
import { LoadingState } from "../components/LoadingState";
import { Route, Routes, useLocation } from "react-router-dom";
import { AppShell } from "../components/AppShell";
import { HomePage } from "../pages/HomePage";
import { NotFoundPage } from "../pages/NotFoundPage";
import { routes } from "./routes";
import { AuthProvider } from "../auth/AuthProvider";
import type { AuthGateway } from "../auth/types";
import { RequireAuth } from "../auth/RequireAuth";

import { ProfessionalProvider } from "../professional/ProfessionalProvider";
import type { ProfessionalRepository } from "../professional/types";

import { WorkProvider } from "../work/WorkProvider";
import type { WorkRepository } from "../work/types";

import { MarketplaceProvider } from "../marketplace/MarketplaceProvider";
import type { PublicMarketplace } from "../marketplace/types";

import { PostsProvider } from "../posts/PostsProvider";
import type { ManagedPosts, PublicPosts } from "../posts/types";

import { AdminProvider } from "../admin/AdminProvider";
import type { AdminRepository } from "../admin/types";

import { SubscriptionProvider } from "../subscriptions/SubscriptionProvider";

import { BillingProvider } from "../billing/BillingProvider";

import type { SandboxBillingRepository } from "../billing/types";
import type { SubscriptionRepository } from "../subscriptions/types";
import { MessagesProvider } from "../messages/MessagesProvider";
import type { MessageRepository } from "../messages/repository";

const AccountPage = lazy(() =>
  import("../pages/AccountPage").then((module) => ({ default: module.AccountPage })),
);
const SearchPage = lazy(() =>
  import("../pages/SearchPage").then((module) => ({ default: module.SearchPage })),
);

const ManagedPostPage = lazy(() =>
  import("../pages/ManagedPostPage").then((module) => ({
    default: module.ManagedPostPage,
  })),
);

const AuthPage = lazy(() =>
  import("../pages/AuthPage").then((module) => ({ default: module.AuthPage })),
);

const AuthCallbackPage = lazy(() =>
  import("../pages/AuthCallbackPage").then((module) => ({
    default: module.AuthCallbackPage,
  })),
);

const PersonalDataPage = lazy(() =>
  import("../pages/PersonalDataPage").then((module) => ({
    default: module.PersonalDataPage,
  })),
);

const ProfessionalRegistrationPage = lazy(() =>
  import("../pages/ProfessionalRegistrationPage").then((module) => ({
    default: module.ProfessionalRegistrationPage,
  })),
);

const BusinessPrivateDataPage = lazy(() =>
  import("../pages/BusinessPrivateDataPage").then((module) => ({
    default: module.BusinessPrivateDataPage,
  })),
);

const ProfessionalEditorPage = lazy(() =>
  import("../pages/ProfessionalEditorPage").then((module) => ({
    default: module.ProfessionalEditorPage,
  })),
);

const PresentationPage = lazy(() =>
  import("../pages/PresentationPage").then((module) => ({
    default: module.PresentationPage,
  })),
);
const ProfessionalSpacePage = lazy(() =>
  import("../pages/ProfessionalSpacePage").then((module) => ({
    default: module.ProfessionalSpacePage,
  })),
);
const ProfilePreviewPage = lazy(() =>
  import("../pages/ProfilePreviewPage").then((module) => ({
    default: module.ProfilePreviewPage,
  })),
);

const AccountSecurityPage = lazy(() =>
  import("../pages/AccountSecurityPage").then((module) => ({
    default: module.AccountSecurityPage,
  })),
);

const ServicesPage = lazy(() =>
  import("../pages/ServicesPage").then((module) => ({
    default: module.ServicesPage,
  })),
);

const PresenceEditor = lazy(() => import('../businessPresence/PresenceEditor').then(m => ({default:m.PresenceEditor})));

const PortfolioPage = lazy(() =>
  import("../pages/PortfolioPage").then((module) => ({
    default: module.PortfolioPage,
  })),
);

const PublicProviderPage = lazy(() =>
  import("../pages/PublicProviderPage").then((module) => ({
    default: module.PublicProviderPage,
  })),
);
const PublicPortfolioPhotoPage = lazy(() =>
  import("../pages/PublicPortfolioPhotoPage").then((module) => ({default: module.PublicPortfolioPhotoPage})),
);

const WorkPostsPage = lazy(() =>
  import("../pages/WorkPostsPage").then((module) => ({
    default: module.WorkPostsPage,
  })),
);

const PublicWorkPage = lazy(() =>
  import("../pages/PublicWorkPage").then((module) => ({
    default: module.PublicWorkPage,
  })),
);

const AdminInstallPage = lazy(() =>
  import("../admin/AdminInstallPage").then((module) => ({ default: module.AdminInstallPage })),
);
const AdminPage = lazy(() =>
  import("../admin/AdminPage").then((module) => ({
    default: module.AdminPage,
  })),
);

const SubscriptionsPage = lazy(() =>
  import("../subscriptions/SubscriptionViews").then((module) => ({
    default: module.SubscriptionsPage,
  })),
);

const SandboxBillingPage = lazy(() =>
  import("../billing/BillingViews").then((module) => ({
    default: module.SandboxBillingPage,
  })),
);
const MessagesInboxPage = lazy(() =>
  import("../messages/MessagesPages").then((module) => ({
    default: module.MessagesInboxPage,
  })),
);
const NewConversationPage = lazy(() =>
  import("../messages/MessagesPages").then((module) => ({
    default: module.NewConversationPage,
  })),
);
const NewAccountConversationPage = lazy(() =>
  import("../messages/MessagesPages").then((m) => ({
    default: m.NewAccountConversationPage,
  })),
);
const ConversationPage = lazy(() =>
  import("../messages/MessagesPages").then((module) => ({
    default: module.ConversationPage,
  })),
);

const titles: Record<string, string> = {
  [routes.home]: "Início",
  [routes.search]: "Buscar",
  [routes.account]: "Minha conta",
  "/entrar": "Entrar",
  "/criar-conta": "Criar conta",
  "/recuperar-senha": "Recuperar senha",
  "/redefinir-senha": "Definir nova senha",
  "/auth/retorno": "Confirmar acesso",
  "/conta/dados": "Dados da conta",
  "/conta/seguranca": "Segurança e acesso",
  "/conta/configuracoes": "Configurações",
  "/conta/configuracoes/notificacoes": "Notificações",
  "/admin": "Administração",
  "/admin/": "Administração",
  "/admin/instalar": "Instalar Pereirão Admin",
  "/admin/entrar": "Entrar no Pereirão Admin",
  "/conta/assinaturas": "Assinaturas",
  "/mensagens": "Mensagens",
};

const PersonalPostsPage = lazy(() =>
  import("../social/PersonalPages").then((m) => ({
    default: m.PersonalPostsPage,
  })),
);
const PersonalPostPage = lazy(() =>
  import("../social/PersonalPages").then((m) => ({
    default: m.PersonalPostPage,
  })),
);
const PersonalProfilePage = lazy(() =>
  import("../social/PersonalPages").then((m) => ({
    default: m.PersonalProfilePage,
  })),
);
export function App({
  authGateway,
  professionalRepository,
  workRepository,
  marketplaceRepository,
  managedPosts,
  publicPosts,
  adminRepository,
  subscriptionRepository,
  billingRepository,
  messageRepository,
  presentationRepository,
  hoursRepository,
  offersRepository,
  crmRepository,
  agendaRepository,
  financeRepository,
}: {
  authGateway?: AuthGateway | null;
  professionalRepository?: ProfessionalRepository | null;
  workRepository?: WorkRepository | null;
  marketplaceRepository?: PublicMarketplace | null;
  managedPosts?: ManagedPosts | null;
  publicPosts?: PublicPosts | null;
  adminRepository?: AdminRepository | null;
  subscriptionRepository?: SubscriptionRepository | null;
  billingRepository?: SandboxBillingRepository | null;
  messageRepository?: MessageRepository | null;
  presentationRepository?: PresentationRepository | null;
  hoursRepository?: HoursRepository | null;
  offersRepository?: OffersRepository;
  crmRepository?: CrmRepository | null;
  agendaRepository?: AgendaRepository | null;
  financeRepository?: FinanceRepository | null;
}) {
  return (
    <AuthProvider gateway={authGateway}>
      <ProfessionalProvider repository={professionalRepository}>
        <WorkProvider repository={workRepository}>
          <MarketplaceProvider repository={marketplaceRepository}>
            <PostsProvider managed={managedPosts} publicPosts={publicPosts}>
              <AdminProvider repository={adminRepository}>
                <SubscriptionProvider repository={subscriptionRepository}>
                  <BillingProvider repository={billingRepository}>
                    <PresentationProvider value={presentationRepository}>
                      <HoursProvider repository={hoursRepository}><MessagesProvider repository={messageRepository}>
                        <PushProvider><OffersProvider repository={offersRepository}><CrmProvider value={crmRepository}><AgendaProvider value={agendaRepository}><FinanceProvider value={financeRepository}><AppRoutes /></FinanceProvider></AgendaProvider></CrmProvider></OffersProvider></PushProvider>
                      </MessagesProvider></HoursProvider>
                    </PresentationProvider>
                  </BillingProvider>
                </SubscriptionProvider>
              </AdminProvider>
            </PostsProvider>
          </MarketplaceProvider>
        </WorkProvider>
      </ProfessionalProvider>
    </AuthProvider>
  );
}

function AppRoutes() {
  const { pathname } = useLocation();
  useEffect(() => {
    document.title = `${pathname.startsWith("/conta/gestao") ? "Minha Gestão" : titles[pathname] ?? (pathname.startsWith("/trabalhos/") ? "Trabalho realizado" : pathname.endsWith("/publicacoes") ? "Publicações" : pathname.startsWith("/prestadores/") ? "Perfil profissional" : pathname.endsWith("/servicos") ? "Meus serviços" : pathname.endsWith("/trabalhos") ? "Fotos e trabalhos" : pathname.startsWith("/conta/profissional") ? "Meu perfil profissional" : "Página não encontrada")} | PEREIRÃO`;
  }, [pathname]);

  return (
    <Routes>
      <Route path="/admin/instalar" element={<Suspense fallback={<LoadingState>Carregando instalação…</LoadingState>}><AdminInstallPage /></Suspense>} />
      <Route path="/admin/entrar" element={<main className="page-container"><Suspense fallback={<LoadingState>Carregando acesso…</LoadingState>}><AuthPage mode="login" defaultNext="/admin/" /></Suspense></main>} />
      <Route element={<RequireAuth loginPath="/admin/entrar" />}>
        <Route
          path="/admin"
          element={
            <RouteBoundary>
              <Suspense
                fallback={
                  <LoadingState>Carregando administração…</LoadingState>
                }
              >
                <AdminPage />
              </Suspense>
            </RouteBoundary>
          }
        />
      </Route>
      <Route element={<AppShell />}>
        <Route path={routes.home} element={<HomePage />} />
        <Route path="/ofertas/:source/:offerId" element={<OfferPage key={pathname}/>} />
        <Route path={routes.search} element={<SearchPage />} />
        <Route
          path="/prestadores/:slug"
          element={<PublicProviderPage key={pathname} />}
        />
        <Route path="/prestadores/:slug/fotos/:photoId" element={<PublicPortfolioPhotoPage key={pathname}/>} />
        <Route
          path="/trabalhos/:postId"
          element={<PublicWorkPage key={pathname} />}
        />
        <Route path={routes.account} element={<AccountPage />} />
        <Route path="/entrar" element={<AuthPage key="login" mode="login" />} />
        <Route
          path="/criar-conta"
          element={<AuthPage key="signup" mode="signup" />}
        />
        <Route
          path="/recuperar-senha"
          element={<AuthPage key="recovery" mode="recovery" />}
        />
        <Route path="/auth/retorno" element={<AuthCallbackPage />} />
        <Route element={<RequireAuth />}>
          <Route path="/conta/profissional/:businessId/perfil/ofertas/:source/:offerId" element={<OfferPage key={pathname} privateView/>}/>
          <Route path="/conta/profissional/:businessId/previa/ofertas/:source/:offerId" element={<OfferPage key={pathname} privateView readOnly/>}/>
          <Route path="/conta/profissional/:businessId/ofertas" element={<OffersPage key={pathname}/>} />
          <Route path="/conta/gestao" element={<Suspense fallback={<LoadingState>Carregando gestão…</LoadingState>}><CrmPage /></Suspense>}/>
          <Route path="/conta/gestao/:businessId/:section?" element={<Suspense fallback={<LoadingState>Carregando gestão…</LoadingState>}><CrmPage /></Suspense>}/>
          <Route path="/conta/publicacoes" element={<PersonalPostsPage />} />
          <Route path="/mensagens" element={<MessagesInboxPage />} />
          <Route
            path="/mensagens/pessoa/:authorId"
            element={<NewAccountConversationPage />}
          />
          <Route
            path="/mensagens/projeto/:workId"
            element={<NewAccountConversationPage />}
          />
          <Route
            path="/mensagens/iniciar/:businessId"
            element={<NewConversationPage />}
          />
          <Route
            path="/mensagens/:conversationId"
            element={<ConversationPage key={pathname} />}
          />
          <Route path="/conta/assinaturas" element={<SubscriptionsPage />} />
          <Route
            path="/conta/profissional/:businessId/assinatura"
            element={<SandboxBillingPage key={pathname} />}
          />
          <Route path="/conta/dados" element={<PersonalDataPage />} />
          <Route path="/conta/configuracoes" element={<AccountSettingsPage />} />
          <Route path="/conta/configuracoes/notificacoes" element={<NotificationSettingsPage />} />
          <Route path="/conta/seguranca" element={<AccountSecurityPage />} />
          <Route
            path="/redefinir-senha"
            element={<AuthPage key="password" mode="password" />}
          />
          <Route
            path="/conta/profissional"
            element={<ProfessionalSpacePage />}
          />
          <Route
            path="/conta/profissional/cadastro"
            element={<ProfessionalRegistrationPage key="create" />}
          />
          <Route path="/conta/profissional/:businessId/equipe-localizacao" element={<PresenceEditor key={pathname}/>}/>
          <Route
            path="/conta/profissional/:businessId/editar"
            element={<ProfessionalEditorPage key={pathname} />}
          />
          <Route
            path="/conta/profissional/:businessId/dados-empresariais"
            element={<BusinessPrivateDataPage key={pathname} />}
          />
          <Route
            path="/conta/profissional/:businessId/apresentacao"
            element={<PresentationPage key={pathname} />}
          />
          <Route
            path="/conta/profissional/:businessId/publicacoes/:postId"
            element={<ManagedPostPage key={pathname} />}
          />
          <Route
            path="/conta/profissional/:businessId/previa/publicacoes/:postId"
            element={<ManagedPostPage key={pathname} readOnly />}
          />
          <Route
            path="/conta/profissional/:businessId/perfil"
            element={<ProfilePreviewPage key={pathname} />}
          />
          <Route
            path="/conta/profissional/:businessId/previa"
            element={<ProfilePreviewPage key={pathname} readOnly />}
          />
          <Route
            path="/conta/profissional/:businessId/servicos"
            element={<ServicesPage key={pathname} />}
          />
          <Route
            path="/conta/profissional/:businessId/trabalhos"
            element={<PortfolioPage key={pathname} />}
          />
          <Route
            path="/conta/profissional/:businessId/publicacoes"
            element={<WorkPostsPage key={pathname} />}
          />
        </Route>
        <Route
          path="/publicacoes/:postId"
          element={<PersonalPostPage key={pathname} />}
        />
        <Route
          path="/pessoas/:authorId"
          element={<PersonalProfilePage key={pathname} />}
        />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
