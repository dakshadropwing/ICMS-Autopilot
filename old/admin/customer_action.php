<?php
include('../connection.php');
if(isset($_REQUEST['cus_submit']))
{
  $qry="select * from t_idgen where f_name='t_customer'";
  $qr=mysql_query($qry);
  $res=mysql_fetch_array($qr);
  $id=$res['f_id'];
  
  $gen_id=$id+1;
  $cuname=$_REQUEST['cuname'];
  $coname=$_REQUEST['coname'];  
  $addr=$_REQUEST['addr'];
  $ph=$_REQUEST['pho'];
  $mail=$_REQUEST['email'];
  $agre=$_REQUEST['agree'];
  $from=$_REQUEST['vfrom'];
  $upto=$_REQUEST['vupto'];
  $dat=date("d-m-Y");
  $status=$_REQUEST['status'];
  
  
   $query33="insert into t_cust_details values('$gen_id','$cuname','$coname','$addr','$ph','$mail','$agre','$from','$upto','$dat','$status')";
    $qry=mysql_query($query33);
   if($qry)
    {
      mysql_query("update t_idgen set f_id='$gen_id' where f_name='t_customer' ");
	  $result1 ="Record Inserted successfully";
	  @header("location:admin_weight_details.php?pid=$gen_id");   
   }
  else
   {
      $result1 ="Record is failed to submit";
   }
    
}



if(isset($_REQUEST['cus_modify']))
{
   $uid1=$_REQUEST['id'];
   
  $cuname1=$_REQUEST['cuname1'];
  $coname1=$_REQUEST['coname1'];
  $addr1=$_REQUEST['addr1'];
  $ph1=$_REQUEST['pho1'];
  $mail1=$_REQUEST['email1'];
  $agre1=$_REQUEST['agree1'];
  $from1=$_REQUEST['vfrom1'];
  $upto1=$_REQUEST['vupto1'];
 
 $query3="update t_cust_details set f_cust_name='$cuname1',f_comp_name='$coname1',f_address ='$addr1',f_phone='$ph1',f_mail='$mail1',f_agree_date='$agre1',f_valid_from='$from1',f_valid_upto='$upto1' where f_cust_id='$uid1'";
	
    $qr=mysql_query($query3);
	if($qr)
    {
      $result2 ="Record Updated successfully";
	  @header("location:admin_customer_view.php?pid=$_REQUEST[pid]");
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
	$delete=mysql_query("update t_cust_details set f_status='Active' where f_cust_id='".$_REQUEST['id']."'");
	@header("location:admin_customer_view.php?pid=$_REQUEST[pid]");
	}
	
	if($_REQUEST['act']=='InActive')
	{
	@extract($_POST);
	
	$delete=mysql_query("update t_cust_details set f_status='InActive' where f_cust_id='".$_REQUEST['id']."'");
	@header("location:admin_customer_view.php?pid=$_REQUEST[pid]");
	}



/********************************************************************************/

if(isset($_REQUEST['agree_submit']))
{
  $q="select * from t_idgen where f_name='t_customer'";
  $qre=mysql_query($q);
  $rese=mysql_fetch_array($qre);
  $id=$rese['f_id'];
  
  
  $qry="select * from t_idgen where f_name='t_agreement'";
  $qr=mysql_query($qry);
  $res=mysql_fetch_array($qr);
  $id1=$res['f_id'];
/*  echo $gen_id;*/
  $gen_id1=$id1+1;
  $vnam=$_REQUEST['vendor'];
  $zone=$_REQUEST['zone'];
  $rat=$_REQUEST['rate'];
  $weit=$_REQUEST['weight'];
  $disc=$_REQUEST['dis'];
  $pris=$_REQUEST['price'];
  $fuelch=$_REQUEST['fuel'];
  $dat=date("Y-m-d");
  $status=$_REQUEST['status'];
  
  
   $que="insert into t_agree_details values('$id','$gen_id1','$vnam','$zone','$rat','$weit','$disc','$pris','$fuelch','$dat','$status')";
    $q=mysql_query($que);
   if($q)
    {
      mysql_query("update t_idgen set f_id='$gen_id1' where f_name='t_agreement' ");
	  $result3 ="Record Inserted successfully";
	    @header("location:admin_customer_view.php?pid=$_REQUEST[pid]");   
   }
  else
   {
      $result3 ="Record is failed to submit";
   }
  
}


if(isset($_REQUEST['agree_modify']))
{
   $uid1=$_REQUEST['id1'];
   
  $vnam1=$_REQUEST['vendor1'];
  $zone1=$_REQUEST['zone1'];
  $rat1=$_REQUEST['rate1'];
  $weit1=$_REQUEST['weight1'];
  $disc1=$_REQUEST['dis1'];
  $pris1=$_REQUEST['price1'];
  $fuelch1=$_REQUEST['fuel1'];
 
 $que="update t_agree_details set f_vendor_name='$vnam1',f_zone='$zone1',f_rate ='$rat1',f_weight='$weit1',f_discount='$disc1',f_price='$pris1',f_fuelcharge='$fuelch1' where f_agree_id='$uid1'";
	
    $qrr=mysql_query($que);
	if($qrr)
    {
      $result4 ="Record Updated successfully";
	   @header("location:admin_agreement_view.php?pid=$_REQUEST[pid]");
   }
  else
   {
      $result4 ="Record is failed to Update";
   }
  
   }
   


if($_REQUEST['ac']=='Active')
	{
	
	@extract($_POST);
	$delete1=mysql_query("update t_agree_details set f_astatus='Active' where f_agree_id='".$_REQUEST['id1']."'");
	@header("location:admin_agreement_view.php?pid=$_REQUEST[pid]");
	}
	
	if($_REQUEST['ac']=='InActive')
	{
	@extract($_POST);
	
	$delete1=mysql_query("update t_agree_details set f_astatus='InActive' where f_agree_id='".$_REQUEST['id1']."'");
	@header("location:admin_agreement_view.php?pid=$_REQUEST[pid]");
	}


?>
