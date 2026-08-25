<?php

include('../connection.php');

if(isset($_REQUEST['tax_submit']))
{
  $qry="select * from t_idgen where f_name='t_tax'";
  $qr=mysql_query($qry);
  $res=mysql_fetch_array($qr);
  $id=$res['f_id'];
  
  $gen_id=$id+1;
  $name=$_REQUEST['desc'];
  $amount=$_REQUEST['amount'];
  $status=$_REQUEST['status'];
  $dat=date("Y-m-d");
 
  
  
    $query33="insert into t_tax_details values('$gen_id','$name','$amount','$dat','$status')";
    $qry=mysql_query($query33);
   if($qry)
    {
      mysql_query("update t_idgen set f_id='$gen_id' where f_name='t_tax' ");
	  $result1 ="Record Inserted successfully";
	 // @header("location:admin_tax_view.php?pid=$_REQUEST[pid]");  
   }
  else
   {
      $result1 ="Record is failed to submit";
   }
    
}




if(isset($_REQUEST['tax_modify']))
{
   $uid=$_REQUEST['id'];  
  
   $de=$_REQUEST['desc1'];
   $amo=$_REQUEST['amount1'];
 
 $que="update t_tax_details set f_tax_desc='$de',f_percent='$amo' where f_tax_id='$uid'";
	
    $qrr=mysql_query($que);
	if($qrr)
    {
      $result4 ="Record Updated successfully";
	 @header("location:admin_tax_view.php?pid=$_REQUEST[pid]");
   }
  else
   {
      $result4 ="Record is failed to Update";
   }
  
   }
   

/*****************add**************************/
if($_REQUEST['act']=='Active')
	{
	
	@extract($_POST);
	$delete=mysql_query("update t_tax_details set f_status='Active' where f_tax_id='".$_REQUEST['id']."'");
	@header("location:admin_tax_view.php?pid=$_REQUEST[pid]");
	}
	
	if($_REQUEST['act']=='InActive')
	{
	@extract($_POST);
	
	$delete=mysql_query("update t_tax_details set f_status='InActive' where f_tax_id='".$_REQUEST['id']."'");
	@header("location:admin_tax_view.php?pid=$_REQUEST[pid]");
	}
?>