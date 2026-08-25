<?php
defined('BASEPATH') OR exit('No direct script access allowed');

class Login extends CI_Controller 
{

    function __construct() 
    {
        parent::__construct();
        $this->load->model('admin/Model_login');
    }

    public function index()
    {
        $error = '';

        $data['setting'] = $this->Model_login->get_setting_data();

        $logged_in = $this->session->userdata('logged_in');
        if($logged_in)
        {
            redirect(base_url().'admin/dashboard');
        }

        if(isset($_POST['form1'])) {

            // Getting the form data
            $email = $this->input->post('email',true);
            $password = $this->input->post('password',true);

            // Checking the email address
            $un = $this->Model_login->check_email($email);

            if(!$un) {
                $error = 'Email address is wrong!';
                $this->session->set_flashdata('error',$error);
                redirect(base_url().'admin');

            } else {

                // When email found, checking the password
                $pw = $this->Model_login->check_password($email,$password);

                if(!$pw) {
                    
                    $error = 'Password is wrong!';
                    $this->session->set_flashdata('error',$error);
                    redirect(base_url().'admin');

                } else {

                    // When email and password both are correct
                    $array = array(
                        'id' => $pw['id'],
                        'email' => $pw['email'],
                        'password' => $pw['password'],
                        'photo' => $pw['photo'],
                        'role' => $pw['role'],
                        'status' => $pw['status'],
                        'logged_in' => true
                    );
                    $this->session->set_userdata($array);
                    redirect(base_url().'admin/dashboard');
                }
            }
        } else {
            $this->load->view('admin/view_login',$data);    
        }
        
    }
    
    public function autologin()
    {
       $email = $this->input->get('email', true);
        $expires = $this->input->get('expires', true);
        $token = $this->input->get('token', true);
    
        if (!$email || !$expires || !$token) {
            show_error("Missing parameters", 403);
        }
    
        if (time() > $expires) {
            show_error("Login link expired", 403);
        }
    
        $data = "$email|$expires";
        $expected_token = hash_hmac('sha256', $data, AUTOLOGIN_SECRET_KEY);
    
        if (!hash_equals($expected_token, $token)) {
            show_error("Invalid token", 403);
        }
    
        $this->load->model('Model_login');
    
        $user = $this->Model_login->check_email($email);
    
        if (!$user) {
            show_error("Invalid or expired token", 403);
        }
    
        // Set session
        $session_data = array(
            'id' => $user['id'],
            'email' => $user['email'],
            'password' => $user['password'],
            'photo' => $user['photo'],
            'role' => $user['role'],
            'status' => $user['status'],
            'logged_in' => true
        );
        $this->session->set_userdata($session_data);
   
    
        // Redirect to dashboard
        redirect(base_url().'admin/dashboard');
    }

    function logout() {
        $this->session->sess_destroy();
        redirect(base_url().'admin');
    }
}
