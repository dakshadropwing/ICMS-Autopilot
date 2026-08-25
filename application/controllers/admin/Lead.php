<?php
defined('BASEPATH') OR exit('No direct script access allowed');

class Lead extends CI_Controller 
{
	function __construct() 
	{
        parent::__construct();
        $this->load->model('admin/Model_common');
        $this->load->model('admin/Model_event');
    }

	public function index()
	{
		$data['setting'] = $this->Model_common->get_setting_data();
		$data['event'] = $this->Model_event->showlead();

		$this->load->view('admin/view_header',$data);
		$this->load->view('admin/view_lead',$data);
		$this->load->view('admin/view_footer');
	}
	
}
