<?php
include('../connection.php');

if(isset($_REQUEST['credit_modify']))
{
   $uid1=$_REQUEST['id'];
   
  $ano1=$_REQUEST['awbno1'];
  $totam1=$_REQUEST['totalam1'];
  $cheq1=$_REQUEST['cheno1'];
  $dd1=$_REQUEST['ddat1'];
  $paya1=$_REQUEST['payable1'];
  
 $query3="update t_payment set f_cheno ='$cheq1',f_paydat='$dd1',f_payable='$paya1' where f_paid='$uid1'";
	
    $qr=mysql_query($query3);
	if($qr)
    {
      $result2 ="Record Updated successfully";
	 
   }
  else
   {
      $result2 ="Record is failed to Update";
   }
   
   }
?>