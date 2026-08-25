<?php
include('../connection.php');

if(isset($_REQUEST['registration_submit']))
{
  $qry="select * from t_idgen where f_name='t_registration'";
  $qr=mysql_query($qry);
  $res=mysql_fetch_array($qr);
  $id=$res['f_id'];
  
  $gen_id=$id+1;
  $e_id=$_REQUEST['eid'];
  $sname=$_REQUEST['staffname'];
  $mail=$_REQUEST['email'];
  $uname=$_REQUEST['uname'];
  $pass=$_REQUEST['pass'];
  $dest=$_REQUEST['dest'];
 $dat=date("Y-m-d");
  $status=$_REQUEST['rstatus'];
  
  
    $query33="insert into t_registration values('$gen_id','$e_id','$sname','$mail','$uname','$pass','$dest','$dat','$status')";
    $qry=mysql_query($query33);
   if($qry)
    {
      mysql_query("update t_idgen set f_id='$gen_id' where f_name='t_registration' ");
	  $result ="Record Inserted successfully";
	   @header("location:admin_staff_view.php?pid=$_REQUEST[pid]"); 
   }
  else
   {
      $result ="Record is failed to submit";
   }
     
}



if(isset($_REQUEST['modify_submit']))
{
   $uid=$_REQUEST['id'];
   
  $e_id1=$_REQUEST['eid1'];
  $sname1=$_REQUEST['staffname1'];
  $mail1=$_REQUEST['email1'];
  $uname1=$_REQUEST['uname1'];
  $pass1=$_REQUEST['pass1'];
  $dest1=$_REQUEST['dest1'];
  
  
  
    $query3="update t_registration set f_staff_id='$e_id1',f_staff_name='$sname1',f_mail='$mail1',f_uname='$uname1',f_pass='$pass1',f_destination='$dest1' where f_reg_id='$uid'";
    $qr=mysql_query($query3);
	if($qr)
    {
      $result2 ="Record Updated successfully"; @header("location:admin_staff_view.php?pid=$_REQUEST[pid]");
   }
  else
   {
      $result2 ="Record is failed to Update";
   }
   
   }
	
/*****************add**************************/
if($_REQUEST['act']=='Active')
	{
	
	@extract($_POST);
	$delete=mysql_query("update t_registration set f_status='Active' where f_reg_id='".$_REQUEST['id']."'");
	@header("location:admin_staff_view.php?pid=$_REQUEST[pid]");
	}
	
	if($_REQUEST['act']=='InActive')
	{
	@extract($_POST);
	
	$delete=mysql_query("update t_registration set f_status='InActive' where f_reg_id='".$_REQUEST['id']."'");
	@header("location:admin_staff_view.php?pid=$_REQUEST[pid]");
	}




?>