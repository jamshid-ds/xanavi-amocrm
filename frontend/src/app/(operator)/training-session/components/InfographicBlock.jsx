import { useTranslation } from 'react-i18next';
import IconifyIcon from '@/components/wrapper/IconifyIcon';

const styles = `
  .infographic-block {
    background: linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%);
    backdrop-filter: blur(7.5px);
    border-radius: 16px;
    border: 1px solid rgba(245, 158, 11, 0.3);
    padding: 24px;
    margin-bottom: 20px;
  }

  .infographic-header {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-bottom: 24px;
  }

  .infographic-icon {
    width: 48px;
    height: 48px;
    border-radius: 12px;
    background: rgba(245, 158, 11, 0.15);
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .infographic-title {
    font-size: 18px;
    font-weight: 600;
    color: #fff;
  }

  .infographic-steps {
    display: flex;
    flex-direction: column;
    gap: 0;
  }

  .infographic-step {
    display: flex;
    align-items: flex-start;
    gap: 16px;
    position: relative;
  }

  .infographic-step-number {
    width: 48px;
    height: 48px;
    border-radius: 50%;
    background: linear-gradient(135deg, #f59e0b 0%, #d97706 100%);
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 18px;
    font-weight: 700;
    color: #1A1F2C;
    flex-shrink: 0;
    z-index: 1;
  }

  .infographic-step-content {
    flex: 1;
    padding-bottom: 24px;
    padding-left: 8px;
    border-left: 2px dashed rgba(245, 158, 11, 0.3);
    margin-left: -25px;
    padding-left: 33px;
  }

  .infographic-step:last-child .infographic-step-content {
    border-left: none;
    padding-bottom: 0;
  }

  .infographic-step-title {
    font-size: 16px;
    font-weight: 600;
    color: #fff;
    margin-bottom: 4px;
  }

  .infographic-step-desc {
    font-size: 14px;
    color: #a0a3ab;
    line-height: 1.5;
  }

  @media (max-width: 768px) {
    .infographic-step-number {
      width: 40px;
      height: 40px;
      font-size: 16px;
    }

    .infographic-step-content {
      margin-left: -21px;
      padding-left: 29px;
    }
  }
`;

const InfographicBlock = ({ block, isCompleted }) => {
  const { t } = useTranslation();
  const steps = block.steps || [];

  return (
    <>
      <style>{styles}</style>
      <div className="infographic-block">
        <div className="infographic-header">
          <div className="infographic-icon">
            <IconifyIcon icon="solar:diagram-up-bold" width={24} style={{ color: '#f59e0b' }} />
          </div>
          <div className="infographic-title">{block.title}</div>
          {isCompleted && (
            <IconifyIcon
              icon="solar:check-circle-bold"
              width={24}
              style={{ color: '#22c55e', marginLeft: 'auto' }}
            />
          )}
        </div>

        <div className="infographic-steps">
          {steps.map((step, idx) => (
            <div key={idx} className="infographic-step">
              <div className="infographic-step-number">{step.num || idx + 1}</div>
              <div className="infographic-step-content">
                <div className="infographic-step-title">{step.title}</div>
                <div className="infographic-step-desc">{step.desc}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </>
  );
};

export default InfographicBlock;
