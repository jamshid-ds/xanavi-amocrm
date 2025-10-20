import { AuthProvider } from '@/context/useAuthContext';
import { LayoutProvider } from '@/context/useLayoutContext';
import { NotificationProvider } from '@/context/useNotificationContext';
import { SidebarProvider } from '@/context/useSidebarContext';
import { HelmetProvider } from 'react-helmet-async';
import { ToastContainer } from 'react-toastify';
const AppProvidersWrapper = ({
  children
}) => {
  return <>
      <HelmetProvider>
        <AuthProvider>
          <LayoutProvider>
            <SidebarProvider>
              <NotificationProvider>
                {children}
                <ToastContainer theme="colored" />
              </NotificationProvider>
            </SidebarProvider>
          </LayoutProvider>
        </AuthProvider>
      </HelmetProvider>
    </>;
};
export default AppProvidersWrapper;