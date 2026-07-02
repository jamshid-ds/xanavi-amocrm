import { lazy } from 'react';
import { Navigate } from 'react-router-dom';
const Dashboards = lazy(() => import('@/app/(admin)/dashboards/page'));
const Calls = lazy(() => import('@/app/(admin)/calls/page'));
const Operators = lazy(() => import('@/app/(admin)/operators/page'));
const Columns = lazy(() => import('@/app/(admin)/columns/page'));
const Documents = lazy(() => import('@/app/(admin)/documents/page'));
const CoachDemo = lazy(() => import('@/app/(admin)/coach-demo/page'));
const CallsEvaluation = lazy(() => import('@/app/(admin)/calls-evaluation/page'));
const Objections = lazy(() => import('@/app/(admin)/objections/page'));
const Training = lazy(() => import('@/app/(admin)/training/page'));
const Rules = lazy(() => import('@/app/(admin)/rules/page'));
const Billing = lazy(() => import('@/app/(admin)/billing/page'));
const Chat = lazy(() => import('@/app/(admin)/chat/page'));
const UsersManagement = lazy(() => import('@/app/(admin)/users/page'));
const Onboarding = lazy(() => import('@/app/(admin)/onboarding/page'));
const Monitoring = lazy(() => import('@/app/(admin)/monitoring/page'));

// Base UI Routes
const Accordions = lazy(() => import('@/app/(admin)/base-ui/accordion/page'));
const Alerts = lazy(() => import('@/app/(admin)/base-ui/alerts/page'));
const Avatars = lazy(() => import('@/app/(admin)/base-ui/avatar/page'));
const Badges = lazy(() => import('@/app/(admin)/base-ui/badge/page'));
const Breadcrumb = lazy(() => import('@/app/(admin)/base-ui/breadcrumb/page'));
const Buttons = lazy(() => import('@/app/(admin)/base-ui/buttons/page'));
const Cards = lazy(() => import('@/app/(admin)/base-ui/cards/page'));
const Carousel = lazy(() => import('@/app/(admin)/base-ui/carousel/page'));
const Collapse = lazy(() => import('@/app/(admin)/base-ui/collapse/page'));
const Dropdowns = lazy(() => import('@/app/(admin)/base-ui/dropdown/page'));
const ListGroup = lazy(() => import('@/app/(admin)/base-ui/list-group/page'));
const Modals = lazy(() => import('@/app/(admin)/base-ui/modals/page'));
const Tabs = lazy(() => import('@/app/(admin)/base-ui/tabs/page'));
const Offcanvas = lazy(() => import('@/app/(admin)/base-ui/offcanvas/page'));
const Pagination = lazy(() => import('@/app/(admin)/base-ui/pagination/page'));
const Placeholders = lazy(() => import('@/app/(admin)/base-ui/placeholders/page'));
const Popovers = lazy(() => import('@/app/(admin)/base-ui/popovers/page'));
const Progress = lazy(() => import('@/app/(admin)/base-ui/progress/page'));
const Spinners = lazy(() => import('@/app/(admin)/base-ui/spinners/page'));
const Toasts = lazy(() => import('@/app/(admin)/base-ui/toasts/page'));
const Tooltips = lazy(() => import('@/app/(admin)/base-ui/tooltips/page'));

// Charts Routes

const Apex = lazy(() => import('@/app/(admin)/apex-chart/page'));

// Forms Routes
const Basic = lazy(() => import('@/app/(admin)/forms/basic/page'));
const FlatPicker = lazy(() => import('@/app/(admin)/forms/flat-picker/page'));
const Validation = lazy(() => import('@/app/(admin)/forms/validation/page'));
const FileUploads = lazy(() => import('@/app/(admin)/forms/file-uploads/page'));
const Editors = lazy(() => import('@/app/(admin)/forms/editors/page'));

// Form Routes
const BasicTable = lazy(() => import('@/app/(admin)/tables/basic/page'));
const GridjsTable = lazy(() => import('@/app/(admin)/tables/gridjs/page'));

// Icon Routes
const BoxIcons = lazy(() => import('@/app/(admin)/icons/boxicons/page'));
const SolarIcons = lazy(() => import('@/app/(admin)/icons/solaricons/page'));

// Auth Routes
const AuthSignIn = lazy(() => import('@/app/(other)/auth/sign-in/page'));
const AuthSignUp = lazy(() => import('@/app/(other)/auth/sign-up/page'));
const DemoSignUp = lazy(() => import('@/app/(other)/auth/demo-sign-up/page'));
const Error404 = lazy(() => import('@/app/(other)/error-pages/pages-404/page'));
const ErrorAlt = lazy(() => import('@/app/(admin)/pages-404-alt/page'));

// Operator Routes
const OperatorTraining = lazy(() => import('@/app/(operator)/training/page'));
const TrainingSession = lazy(() => import('@/app/(operator)/training-session/page'));

//layoutsRoutes

const DarkSideNav = lazy(() => import('@/app/(admin)/(layouts)/dark-sidenav/page'));
const DarkTopNav = lazy(() => import('@/app/(admin)/(layouts)/dark-topnav/page'));
const SmallSideNav = lazy(() => import('@/app/(admin)/(layouts)/small-sidenav/page'));
const HiddenSideNav = lazy(() => import('@/app/(admin)/(layouts)/hidden-sidenav/page'));
const DarkMode = lazy(() => import('@/app/(admin)/(layouts)/dark-mode/page'));
const initialRoutes = [{
  path: '/',
  name: 'root',
  element: <Navigate to="/dashboards" />
}];
const generalRoutes = [{
  path: '/dashboards',
  name: 'Dashboards',
  element: <Dashboards />
}, {
  path: '/calls',
  name: 'Calls',
  element: <Calls />
}, {
  path: '/operators',
  name: 'Operators',
  element: <Operators />
}, {
  path: '/columns',
  name: 'Columns',
  element: <Columns />
}, {
  path: '/documents',
  name: 'Documents',
  element: <Documents />
}, {
  path: '/coach-demo',
  name: 'Coach Demo',
  element: <CoachDemo />
}, {
  path: '/calls-evaluation',
  name: 'Calls Evaluation',
  element: <CallsEvaluation />
}, {
  path: '/objections',
  name: 'Objections',
  element: <Objections />
}, {
  path: '/training',
  name: 'Training',
  element: <Training />
}, {
  path: '/rules',
  name: 'Rules',
  element: <Rules />
}, {
  path: '/billing',
  name: 'Billing',
  element: <Billing />
}, {
  path: '/chat',
  name: 'Chat',
  element: <Chat />
}, {
  path: '/users',
  name: 'Users',
  element: <UsersManagement />
}, {
  path: '/monitoring',
  name: 'Monitoring',
  element: <Monitoring />
}];

// Onboarding route — full screen, no sidebar
export const onboardingRoutes = [{
  path: '/onboarding',
  name: 'Onboarding',
  element: <Onboarding />
}];
export const authRoutes = [{
  name: 'Sign In',
  path: '/auth/sign-in',
  element: <AuthSignIn />
}, {
  name: 'Sign Up',
  path: '/auth/sign-up',
  element: <AuthSignUp />
}, {
  name: 'Demo Sign Up',
  path: '/auth/demo-sign-up',
  element: <DemoSignUp />
}, {
  name: '404 Error',
  path: '/error-pages/pages-404',
  element: <Error404 />
}];
const baseUIRoutes = [{
  name: 'Accordions',
  path: '/base-ui/accordion',
  element: <Accordions />
}, {
  name: 'Alerts',
  path: '/base-ui/alerts',
  element: <Alerts />
}, {
  name: 'Avatars',
  path: '/base-ui/avatar',
  element: <Avatars />
}, {
  name: 'Badges',
  path: '/base-ui/badge',
  element: <Badges />
}, {
  name: 'Breadcrumb',
  path: '/base-ui/breadcrumb',
  element: <Breadcrumb />
}, {
  name: 'Buttons',
  path: '/base-ui/buttons',
  element: <Buttons />
}, {
  name: 'Cards',
  path: '/base-ui/cards',
  element: <Cards />
}, {
  name: 'Carousel',
  path: '/base-ui/carousel',
  element: <Carousel />
}, {
  name: 'Collapse',
  path: '/base-ui/collapse',
  element: <Collapse />
}, {
  name: 'Dropdowns',
  path: '/base-ui/dropdown',
  element: <Dropdowns />
}, {
  name: 'List Group',
  path: '/base-ui/list-group',
  element: <ListGroup />
}, {
  name: 'Modals',
  path: '/base-ui/modals',
  element: <Modals />
}, {
  name: 'Tabs',
  path: '/base-ui/tabs',
  element: <Tabs />
}, {
  name: 'Offcanvas',
  path: '/base-ui/offcanvas',
  element: <Offcanvas />
}, {
  name: 'Pagination',
  path: '/base-ui/pagination',
  element: <Pagination />
}, {
  name: 'Placeholders',
  path: '/base-ui/placeholders',
  element: <Placeholders />
}, {
  name: 'Popovers',
  path: '/base-ui/popovers',
  element: <Popovers />
}, {
  name: 'Progress',
  path: '/base-ui/progress',
  element: <Progress />
}, {
  name: 'Spinners',
  path: '/base-ui/spinners',
  element: <Spinners />
}, {
  name: 'Toasts',
  path: '/base-ui/toasts',
  element: <Toasts />
}, {
  name: 'Tooltips',
  path: '/base-ui/tooltips',
  element: <Tooltips />
}];
const chartsMapsRoutes = [{
  path: '/apex-chart',
  name: 'Apex charts',
  element: <Apex />
}, {
  name: '404 Error',
  path: '/pages-404-alt',
  element: <ErrorAlt />
}];
const formsRoutes = [{
  name: 'Basic Elements',
  path: '/forms/basic',
  element: <Basic />
}, {
  name: 'Flat Picker',
  path: '/forms/flat-picker',
  element: <FlatPicker />
}, {
  name: 'Validation',
  path: '/forms/validation',
  element: <Validation />
}, {
  name: 'File Uploads',
  path: '/forms/file-uploads',
  element: <FileUploads />
}, {
  name: 'Editors',
  path: '/forms/editors',
  element: <Editors />
}];
const tableRoutes = [{
  name: 'Basic Tables',
  path: '/tables/basic',
  element: <BasicTable />
}, {
  name: 'Grid JS',
  path: '/tables/gridjs',
  element: <GridjsTable />
}];
const iconRoutes = [{
  name: 'Boxicons',
  path: '/icons/boxicons',
  element: <BoxIcons />
}, {
  name: 'SolarIcon',
  path: '/icons/solaricons',
  element: <SolarIcons />
}];
const layoutsRoutes = [{
  name: 'dark sidenav',
  path: '/dark-sidenav',
  element: <DarkSideNav />
}, {
  name: 'dark topnav',
  path: '/dark-topnav',
  element: <DarkTopNav />
}, {
  name: 'small sidenav',
  path: '/small-sidenav',
  element: <SmallSideNav />
}, {
  name: 'hidden sidenav',
  path: '/hidden-sidenav',
  element: <HiddenSideNav />
}, {
  name: 'dark mode',
  path: '/dark-mode',
  element: <DarkMode />
}];
// Operator-specific routes (use OperatorLayout)
export const operatorRoutes = [{
  path: '/operator/training',
  name: 'Operator Training',
  element: <OperatorTraining />
}, {
  path: '/operator/training/:id',
  name: 'Training Session',
  element: <TrainingSession />
}];

export const appRoutes = [...initialRoutes,
// ...authRoutes,
...baseUIRoutes, ...formsRoutes, ...generalRoutes, ...chartsMapsRoutes, ...layoutsRoutes, ...tableRoutes, ...iconRoutes];