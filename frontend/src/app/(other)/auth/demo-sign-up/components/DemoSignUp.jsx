import { useEffect } from 'react';
import TextFormInput from '@/components/from/TextFormInput';
import PasswordFormInput from '@/components/from/PasswordFormInput';
import { Card, CardBody, Col, Row, Form, Alert } from 'react-bootstrap';
import { Link } from 'react-router-dom';
import useDemoSignUp from '../useDemoSignUp';

const DemoSignUp = () => {
  useEffect(() => {
    document.body.classList.add('authentication-bg');
    return () => {
      document.body.classList.remove('authentication-bg');
    };
  }, []);

  const { loading, register, control, presetPaths, selectPresetPath } = useDemoSignUp();
  return <>
      <div className="">
        <div className="account-pages py-5">
          <div className="container">
            <Row className=" justify-content-center">
              <Col md={6} lg={5}>
                <Card className=" border-0 shadow-lg">
                  <CardBody className=" p-5">
                    <div className="text-center">
                      <h2 className="fw-bold mb-2" style={{ fontSize: '2.5rem', color: '#6366f1' }}>ROP AI</h2>
                      <span className="badge bg-warning text-dark mb-3">DEMO MODE</span>
                      <h4 className="fw-bold text-dark mb-2">Demo Account</h4>
                      <p className="text-muted">Import audio files from local folder</p>
                    </div>

                    <Alert variant="info" className="small">
                      <i className="ri-information-line me-2"></i>
                      This mode imports audio files from your local folder instead of AmoCRM.
                    </Alert>

                    <form onSubmit={register} className="mt-3">
                      <div className="mb-3">
                        <TextFormInput control={control} name="username" placeholder="Choose a username" className="form-control" label="Username" containerClass="mb-3" />
                        <Form.Text className="text-muted">At least 3 characters</Form.Text>
                      </div>
                      <div className="mb-3">
                        <PasswordFormInput control={control} name="password" placeholder="Choose a password" className="form-control" label="Password" containerClass="mb-3" />
                        <Form.Text className="text-muted">At least 6 characters</Form.Text>
                      </div>
                      <div className="mb-3">
                        <PasswordFormInput control={control} name="confirmPassword" placeholder="Re-enter password" className="form-control" label="Confirm Password" containerClass="mb-3" />
                      </div>
                      <div className="mb-3">
                        <Form.Group>
                          <Form.Label>Audio Files Folder Path</Form.Label>
                          <TextFormInput control={control} name="folder_path" placeholder="/Users/username/Downloads/AudioFiles" className="form-control" containerClass="mb-2" />
                          <div className="d-flex gap-2 flex-wrap mb-2">
                            {presetPaths.map((preset) => (
                              <button
                                key={preset.path}
                                type="button"
                                className="btn btn-outline-secondary btn-sm"
                                onClick={() => selectPresetPath(preset.path)}
                              >
                                {preset.label}
                              </button>
                            ))}
                          </div>
                          <Form.Text className="text-muted">Full path to folder with MP3/M4A files</Form.Text>
                        </Form.Group>
                      </div>
                      <div className="mb-1 text-center d-grid">
                        <button disabled={loading} className="btn btn-warning btn-lg fw-medium" type="submit">
                          {loading ? 'Creating Demo Account...' : 'Create Demo Account'}
                        </button>
                      </div>
                    </form>
                  </CardBody>
                </Card>
                <p className="text-center mt-4 text-white text-opacity-50">
                  Want to connect AmoCRM?&nbsp;
                  <Link to="/auth/sign-up" className="text-decoration-none text-white fw-bold">
                    Regular Sign Up
                  </Link>
                </p>
                <p className="text-center text-white text-opacity-50">
                  Already have an account?&nbsp;
                  <Link to="/auth/sign-in" className="text-decoration-none text-white fw-bold">
                    Sign In
                  </Link>
                </p>
              </Col>
            </Row>
          </div>
        </div>
      </div>
    </>;
};
export default DemoSignUp;
