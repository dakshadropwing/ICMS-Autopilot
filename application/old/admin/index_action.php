<?php

@session_start();
ob_start();
include("../connection.php");

$actionvalue=isset($_POST['actionvalue'])?$_POST['actionvalue']:'';



if($actionvalue=="adminAdd")



{

	$user=$_POST['user'];

	$pass=$_POST['pass'];

	

	$qry = "select * from t_registration where f_uname='".$user."' and f_pass='".$pass."' and f_status='Active'";

	$rsl=mysql_query($qry);

	$rows=mysql_num_rows($rsl);

	if($rows>0)

	{	

		$rec=mysql_fetch_array($rsl);

		if($rec['f_destination']=="Admin")

		{	

			$_SESSION['uid']=$rec['f_reg_id'];

			header("location:admin_home_page.php");

		}else{

			$_SESSION['uid']=$rec['f_reg_id'];

			header("location:staff_home_page.php");

		}

	}

	else

	{

		

		header("location:index.php");

		$res="Invalid User";

		 

	}

}

?>

