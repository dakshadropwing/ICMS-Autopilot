<?php
defined('BASEPATH') OR exit('No direct script access allowed');

class Mujib extends MY_Controller {
	
	function __construct()
	{
        parent::__construct();
        $this->load->model('Model_common');
        $this->load->model('Model_home');
        $this->load->model('Model_portfolio');
    }

	public function index()
	{
	    	$this->load->view('mujib');
	}
	
}