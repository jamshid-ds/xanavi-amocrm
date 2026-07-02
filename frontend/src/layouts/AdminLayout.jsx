import AnimationStar from '@/components/AnimationStar';
import Footer from '@/components/layout/Footer';
import { lazy, Suspense, useState } from 'react';
import { Container } from 'react-bootstrap';
import { useSidebarContext } from '@/context/useSidebarContext';
import ChatButton from '@/components/chat/ChatButton';
import ChatModal from '@/components/chat/ChatModal';
import MobileBottomNav from '@/components/layout/MobileBottomNav/MobileBottomNav';
import { VoiceButton } from '@/components/VoiceChat';
import ProcessingStatus from '@/components/ProcessingStatus';
import ActivityLog from '@/components/ActivityLog';
const TopNavigationBar = lazy(() => import('@/components/layout/TopNavigationBar/page'));
const VerticalNavigationBar = lazy(() => import('@/components/layout/VerticalNavigationBar/page'));
const AdminLayout = ({
  children
}) => {
  const { isPinned } = useSidebarContext();
  const [showChat, setShowChat] = useState(false);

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

      {/* Mobile Bottom Navigation */}
      <MobileBottomNav />

      {/* AI Chat Components */}
      <ChatButton onClick={() => setShowChat(prev => !prev)} />
      <ChatModal show={showChat} onHide={() => setShowChat(false)} />

      {/* Voice Autopilot Button */}
      <VoiceButton />

      {/* Live Processing Status */}
      <ProcessingStatus />

      {/* Activity Log */}
      <ActivityLog />
    </div>;
};
export default AdminLayout;