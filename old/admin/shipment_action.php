<?php 

include('../connection.php');
if(isset($_REQUEST['ship_submit']))
{
 
  $qry="select * from t_idgen where f_name='t_shipment'";
  $qr=mysql_query($qry);
  $res=mysql_fetch_array($qr);
  $sid=$res['f_id'];
  
  
  $sh_id=$sid+1;
   $compna=$_REQUEST['comname'];
  
  $awb=$_REQUEST['awb'];
  $ven=$_REQUEST['vendor'];
  $ori=$_REQUEST['origin'];
  $ocode=$_REQUEST['ocode'];
  $ratby=$_REQUEST['shrateby'];
  $zon=$_REQUEST['shzone'];
  $desti=$_REQUEST['dest'];
  $dcode=$_REQUEST['dcode'];
  
  $stype=$_REQUEST['stuff'];
  $pies=$_REQUEST['pieces'];
  $acwait=$_REQUEST['actweit'];
  $void=$_REQUEST['volwitid'];
  $volwait=$_REQUEST['volweit'];
  $chwait=$_REQUEST['charweit'];
  $shname=$_REQUEST['shipname'];
  
  $spho=$_REQUEST['shipph'];
  $conname=$_REQUEST['conname'];
  $cpho=$_REQUEST['conph'];
  $bookdat=$_REQUEST['bookdat'];
  $bk = explode("-", $bookdat);
  $bokdat=$bk['2'].'-'.$bk['1'].'-'.$bk['0']; 
  $booktime=$_REQUEST['booktime'];
  $shval=$_REQUEST['shplval'];
  $fwd=$_REQUEST['fwd'];
  
  $site=$_REQUEST['site'];
  $charge=$_REQUEST['charge'];
  $otcharge=$_REQUEST['otcharge'];
  $duty=$_REQUEST['duty'];
  $disc=$_REQUEST['disamount'];
  $total=$_POST['total'];
  
  
   $fuel=$_REQUEST['fuelsel'];
  $taxamount=$_REQUEST['tax'];
  $totalamount=$_REQUEST['toamount'];
  $pamode=$_REQUEST['mode'];
  $cheno=$_REQUEST['cheque'];
  
   $paya=$_POST['payam'];
   
  
             if($totalamount>=$paya)   
		     {
			
			  $balan=$totalamount-$paya;	    
		         
		       }
			   else
		       {
		   
		          $extra=$paya-$totalamount;
				 
				  
				  
		        }
  
 
  $dat=date("Y-m-d");
 
  
  
  $query33="insert into t_ship_details values('$sh_id','$compna','$awb','$ven','$ori','$ocode','$ratby','$zon','$desti','$dcode','$stype','$pies','$acwait',' $void','$volwait','$chwait','$shname','$spho','$conname','$cpho','$bokdat','$booktime','$shval','$fwd','$site','$charge','$otcharge','$duty','$disc','$total','$fuel','$taxamount','$totalamount','$pamode','','','$dat')";
    $qry=mysql_query($query33);
   if($qry)
    {
      mysql_query("update t_idgen set f_id='$sh_id' where f_name='t_shipment' ");
	  
	                if($pamode=='Cash')
					{
						$payq="select * from t_idgen where f_name='t_payment'";
						$rq=mysql_query($payq);
						$pf=mysql_fetch_array($rq);
						$pid=$pf['f_id'];
						$ppid=$pid+1;
						
						$paquery="insert into t_payment values('$ppid','$awb','$compna','$totalamount','$totalamount','Cash','$cheno','$dat','$paya','$balan','$extra')";
						$pasuc=mysql_query($paquery);
						if($pasuc)
						{
						$r="update t_idgen set f_id='$ppid' where f_name='t_payment'";
						$s=mysql_query($r);
						} 
						
						
						$payq2="select * from t_idgen where f_name='t_received_det'";
						$rq2=mysql_query($payq2);
						$pf2=mysql_fetch_array($rq2);
						$pid2=$pf2['f_id'];
						$ppid2=$pid2+1;
						
						$paquery2="insert into t_received_det values('$ppid2','$awb','$paya','Cash','$dat')";
						$pasuc2=mysql_query($paquery2);
						if($pasuc2)
						{
						$r2="update t_idgen set f_id='$ppid2' where f_name='t_received_det'";
						$s2=mysql_query($r2);
						} 
						
	                  }
	  
	  $selqry="select * from t_idgen where f_name='t_tracking'";
      $resq=mysql_query($selqry);
      $r=mysql_fetch_array($resq);
      $tid=$r['f_id'];
  
	  $gen_id=$tid+1;	  
	 
	           $time_offset ="525"; // current time
               $time_a = ($time_offset * 120);
               $time = date("h:i:s",time() + $time_a);
	 
	  
	  $sine=$_REQUEST['sign'];
	  
    $inquery="insert into t_transac_details values('$gen_id','$awb','$bokdat','$booktime','$ori','In Transit','')";
    $inqry=mysql_query($inquery);
     if($inqry)
    {
	   $a="update t_idgen set f_id='$gen_id' where f_name='t_tracking'";
       $s=mysql_query($a);
	   
	   $an="update t_booklet set f_bstatus='Already Booked' where f_awb='$awb'";
	  $t=mysql_query($an);
	  $result1 ="Record Inserted successfully";
	 /*  @header("location:admin_vendor_view.php?pid=$_REQUEST[pid]");*/
     }
    else
   {
        $result1 ="Record failed to submit";
   }
	  
	  
	  
	  
	  
	 /* @header("location:admin_payment_details.php?pid=$_REQUEST[pid]");*/  
	 
	 
	 
	 
	 
   }
  else
   {
      $result1 ="Record is failed to submit";
   }
     
}



	
	
	
	
	
	
?>