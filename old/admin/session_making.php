<?php
	@ob_start();
	@session_start();
	include("../connection.php");   
	$session=$_SESSION['uid'];
	$selectses = "select * from t_registration where f_reg_id='$session'";
	$qryses = mysql_query($selectses);
	$fetchses = mysql_fetch_array($qryses);
	if(($fetchses['f_reg_id']=="$session" && $fetchses['f_destination']=="Admin")){
		include("admin_header.php");
		/*@header("location:admin_home_page.php");*/
	}
	else
	{
		include("admin_header1.php");
		/*@header("location:staff_home_page.php");*/

	}
	
?>