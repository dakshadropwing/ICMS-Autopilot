<?php
include('../connection.php');
/*if(isset($_REQUEST['invoice_submit']))
{
  $qry="select * from t_idgen where f_name='t_in_gen'";
  $qr=mysql_query($qry);
  $res=mysql_fetch_array($qr);
  $id=$res['f_id'];
  
  $gen_id=$id+1;
  
  $qry1="select * from t_idgen where f_name='t_invoice'";
  $qr1=mysql_query($qry1);
  $res1=mysql_fetch_array($qr1);
  $id1=$res1['f_id'];
  
  $in_id=$id1+1;
  
  $name=$_REQUEST['cname'];
  $camo=$_REQUEST['in_amount'];
  $namou=$_REQUEST['net_amount'];
  $indat=$_REQUEST['in_date'];
 
  $dat=date("d-m-Y");
  $status=$_REQUEST['status'];
  
  
   $query33="insert into t_invoice_details values('$name','$gen_id','$in_id','$camo','$namou','$indat','$dat','$status')";
    $qry=mysql_query($query33);
   if($qry)
    {
      mysql_query("update t_idgen set f_id='$gen_id' where f_name='t_in_gen' ");
	  $ans="update t_idgen set f_id='$in_id' where f_name='t_invoice' ";
	  $s=mysql_query($ans);
	  $result1 ="Record Inserted successfully";
	    @header("location:admin_invoice_view.php?pid=$_REQUEST[pid]");   
   }
  else
   {
      $result1 ="Record is failed to submit";
   }
  
}


if(isset($_REQUEST['invoice_modify']))
{
   $uid=$_REQUEST['id'];
   
  $name1=$_REQUEST['cname1'];
  $gam1=$_REQUEST['in_amount1'];
  $neam1=$_REQUEST['net_amount1'];
  $inda=$_REQUEST['in_date1'];
  
  
  
     $query3="update t_invoice_details set f_cust_id='$name1',f_invoice_gamount='$gam1',f_invoice_netamount='$neam1',f_invoice_date='$inda' where f_invoice_id='$uid'";
    $qr=mysql_query($query3);
	if($qr)
    {
      $result2 ="Record Updated successfully";
	    @header("location:admin_invoice_view.php?pid=$_REQUEST[pid]");
   }
  else
   {
      $result2 ="Record is failed to Update";
   }
 
   }
	
	


if($_REQUEST['act']=='Active')
	{
	
	@extract($_POST);
	$delete=mysql_query("update t_invoice_details set f_instatus='Active' where f_invoice_id='".$_REQUEST['id']."'");
	@header("location:admin_invoice_view.php?pid=$_REQUEST[pid]");
	}
	
	if($_REQUEST['act']=='InActive')
	{
	@extract($_POST);
	
	$delete=mysql_query("update t_invoice_details set f_instatus='InActive' where f_invoice_id='".$_REQUEST['id']."'");
	@header("location:admin_invoice_view.php?pid=$_REQUEST[pid]");
	}
*/
if(isset($_REQUEST['gen_submit']))
{
 
  
  $qry1="select * from t_idgen where f_name='t_innum'";
  $qr1=mysql_query($qry1);
  $row=mysql_num_rows($qr1);
  //if($row>0){
  $res1=mysql_fetch_array($qr1);
  $id1=$res1['f_id'];
  
  
  
  $i_id=$id1+1;
  
	  $in = "In ".$i_id;
  
  /*$name=$_REQUEST['cname'];*/
   $dat=date("d-m-Y");
   $idd=$_POST['cname'];
   $amou=$_POST['gndtot'];
  
  
  
  $adrws=isset($_POST['norws'])?$_POST['norws']:'';	
	
	for($i=1;$i<=$adrws;$i++)

	{
	 $qry="select * from t_idgen where f_name='t_inid'";
  $qr=mysql_query($qry);
  $res=mysql_fetch_array($qr);
	 $id=$res['f_id'];
	$ge_id=$id+1;
	
 $query33="insert into t_invoice values('".$ge_id."','$in','".$_POST['ano_'.$i]."','$idd','$amou','$dat')";
    $qry=mysql_query($query33);
	mysql_query("update t_idgen set f_id='$ge_id' where f_name='t_inid'");
	}
   if($qry)
    {
      
	  $ans="update t_idgen set f_id='$i_id' where f_name='t_innum'";
	  $s=mysql_query($ans);
	  
	  $an="update t_ship_details set f_inno='$in' where f_company='$idd' AND f_inno=''";
	  $t=mysql_query($an);
	  
	  $result1 ="Record Inserted successfully";
	   /* @header("location:admin_invoice_details.php?pid=$_REQUEST[pid]");  */ 
   }
   
  else
   {
       $result1 ="Record is failed to submit";
   }
   
  
}


?>

