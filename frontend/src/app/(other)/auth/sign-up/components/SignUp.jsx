import { useEffect } from 'react';
import DarkLogo from '@/assets/images/logo-dark.png';
import LightLogo from '@/assets/images/logo-light.png';
import TextFormInput from '@/components/from/TextFormInput';
import PasswordFormInput from '@/components/from/PasswordFormInput';
import { Card, CardBody, Col, Row, Form } from 'react-bootstrap';
import { Link } from 'react-router-dom';
import useSignUp from '../useSignUp';

const SignUp = () => {
  useEffect(() => {
    document.body.classList.add('authentication-bg');
    return () => {
      document.body.classList.remove('authentication-bg');
    };
  }, []);

  const { loading, register, control } = useSignUp();
  return <>
      <div className="">
        <div className="account-pages py-5">
          <div className="container">
            <Row className=" justify-content-center">
              <Col md={6} lg={5}>
                <Card className=" border-0 shadow-lg">
                  <CardBody className=" p-5">
                    <div className="text-center">
                      <h2 className="fw-bold mb-4" style={{ fontSize: '2.5rem', color: '#6366f1' }}>Xanavi AI</h2>
                      <h4 className="fw-bold text-dark mb-2">Create Account</h4>
                      <p className="text-muted">Sign up to start analyzing your calls</p>
                    </div>
                    <form onSubmit={register} className="mt-4">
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
                          <Form.Label>AmoCRM Access Token</Form.Label>
                          <TextFormInput control={control} name="amocrm_token" placeholder="Paste your AmoCRM long-term access token" className="form-control" containerClass="mb-0" />
                          <Form.Text className="text-muted">Get this from your AmoCRM integration settings</Form.Text>
                        </Form.Group>
                      </div>
                      <div className="mb-1 text-center d-grid">
                        <button disabled={loading} className="btn btn-dark btn-lg fw-medium" type="submit">
                          {loading ? 'Creating Account...' : 'Create Account'}
                        </button>
                      </div>
                    </form>
                  </CardBody>
                </Card>
                <p className="text-center mt-4 text-white text-opacity-50">
                  I already have an account&nbsp;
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
export default SignUp;