<?php
include('../connection.php');
if(isset($_REQUEST['ship_modify']))
{
   $uid=$_REQUEST['ssid'];
   
  
  
  
  
  $bkdt=$_REQUEST['bookdat1'];
  
  
  $ori1=$_REQUEST['origin1'];
  $ocode1=$_REQUEST['ocode1'];
  
   
  $stype1=$_REQUEST['stuff1'];
  $pies1=$_REQUEST['pieces1'];
  
  
  $conname1=$_REQUEST['conname1'];
  $cpho1=$_REQUEST['conph1'];
   $shval1=$_REQUEST['shplval1'];
   $duty1=$_REQUEST['duty1'];
  
  
  $disam=$_REQUEST['disamount1'];  
  $acwait1=$_REQUEST['actweit1'];
  $volwait1=$_REQUEST['volweit1'];
  $chwait1=$_REQUEST['charweit1'];
  
  $fwd1=$_REQUEST['fwd1'];  
  $site1=$_REQUEST['site1'];
  
  
  $charge1=$_REQUEST['charge1']; 
  $total1=$_REQUEST['total1'];  
  $otcharge1=$_REQUEST['otcharge1'];  
  $taxamount1=$_REQUEST['tax1'];
  $totalamount1=$_REQUEST['toamount1'];  
  
 $que="update t_ship_details set 
		
		f_origin='$ori1',
		f_origin_zip='$ocode1',
		f_stuff_type='$stype1',	
		f_pieces='$pies1',
		f_actual_weight='$acwait1',
		f_vol_weight='$volwait1',		
		f_charged_weight='$chwait1',
		f_consignee_name='$conname1',		
		f_cphone='$cpho1',
		f_booking_date='$bkdt',
		f_ship_value='$shval1',
		f_fwd_no='$fwd1',
		f_site='$site1',
		f_charge='$charge1',
		f_other_charges='$otcharge1',	
		f_duty='$duty1',
		f_discount='$disam',
		f_total='$total1',
		f_servicetaxam='$taxamount1',
		f_total_amount='$totalamount1' 
		where f_ship_id='$uid'";
    $qri=mysql_query($que);
	if($qri)
    {
      $result2 ="Record Updated successfully";
   }
  else
   {
      $result2 ="Record is failed to Update";
   }
   /*@header("location:admin_shipment_view.php?pid=$_REQUEST[pid]");*/
   }
   
   
   
   if(isset($_POST['del']))
   {
   $uid=$_REQUEST['ssid'];
   $qry="select * from t_ship_details where f_ship_id='$uid'";
   $qr=mysql_query($qry);
   $res=mysql_fetch_array($qr);
   $sid=$res['f_awb_no'];
 
        $del = "delete from t_ship_details where f_ship_id='$uid'";
	    $delqry = mysql_query($del);
		
		$del2 = "delete from t_payment where f_awbno='$sid'";
	    $delqry2 = mysql_query($del2);
		
		$del3 = "delete from t_received_det where f_num='$sid'";
	    $delqry3 = mysql_query($del3);
		
		$del4 = "delete from t_transac_details where f_awb_no='$sid'";
	    $delqry4 = mysql_query($del4);
		
		$r="update t_booklet set f_bstatus='Deleted' where f_awb='$sid'";
		$s=mysql_query($r);
		
	 $r1= "Record Deleted Succesfully....";
   
   }
?>