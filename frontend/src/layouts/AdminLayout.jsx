import AnimationStar from '@/components/AnimationStar';
import Footer from '@/components/layout/Footer';
import { lazy, Suspense } from 'react';
import { Container } from 'react-bootstrap';
import { useSidebarContext } from '@/context/useSidebarContext';
const TopNavigationBar = lazy(() => import('@/components/layout/TopNavigationBar/page'));
const VerticalNavigationBar = lazy(() => import('@/components/layout/VerticalNavigationBar/page'));
const AdminLayout = ({
  children
}) => {
  const { isPinned } = useSidebarContext();

  return <div className={`wrapper ${isPinned ? 'sidebar-pinned' : ''}`}>
      <Suspense>
        <TopNavigationBar />
      </Suspense>
      <VerticalNavigationBar />
      {/* <AnimationStar /> */}
      <div className="page-content">
        <Container fluid>{children}</Container>
        <Footer />
      </div>
    </div>;
};
export default AdminLayout;