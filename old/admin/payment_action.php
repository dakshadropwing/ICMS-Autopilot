<?php 
/*code for payment form's*/
	include('../connection.php');
   
     if(isset($_REQUEST['cash_submit']))
		{			  
		$awb=$_REQUEST['awbno'];
		$totalamount=$_REQUEST['balanam'];
		$cheno=$_REQUEST['cacheno'];
		$paya=$_POST['capayable'];
		$date=$_REQUEST['caddat'];
		$bk = explode("-", $date);
        $dat=$bk['2'].'-'.$bk['1'].'-'.$bk['0']; 
		if($totalamount>=$paya)   
			{		
			$balan=$totalamount-$paya;	
			$extra=0;		
			}
		else
			{		
			$extra=$paya-$totalamount;
			$balan=0;		
			}		
			
			$qry = "select * from t_payment where f_awbno='$awb'";
			$qr=mysql_query($qry);
			$rw=mysql_fetch_array($qr);
			$pa=$rw['f_payable'];
			
			$pay=$pa+$paya;
			
		 $paquery="update t_payment set f_tot_amon='$balan',f_cheno='$cheno',f_payable='$pay',f_balance='$balan',f_extra='$extra',f_paydat='$dat' where f_awbno='$awb'";
		 $pasuc=mysql_query($paquery);	
		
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

	if(isset($_REQUEST['credit_submit']))
		{			  
		$awb=$_REQUEST['inno'];
		$totalamount=$_REQUEST['crbalance'];
		$cheno=$_REQUEST['crcheno'];
		$paya=$_POST['crpayable'];
		$date=$_REQUEST['crddat'];
		$dat=date('Y-m-d',strtotime($date));		
		if($totalamount>=$paya)   
			{		
			$balan=$totalamount-$paya;	
			$extra=0;		
			}
		else
			{		
			$extra=$paya-$totalamount;
			$balan=0;		
			}	
			
			$qry = "select * from t_cqpayment where f_invno='$awb'";
			$qr=mysql_query($qry);
			$rw=mysql_fetch_array($qr);
			$pa=$rw['f_payable'];
			
			$pay=$pa+$paya;		
	$paquery="update t_cqpayment set f_totalam='$balan',f_cheno='$cheno',f_payable='$pay',f_balance='$balan',f_extraam='$extra',f_paydate='$dat' where f_invno='$awb'";
    $pasuc=mysql_query($paquery);	
	
	$payq2="select * from t_idgen where f_name='t_received_det'";
						$rq2=mysql_query($payq2);
						$pf2=mysql_fetch_array($rq2);
						$pid2=$pf2['f_id'];
						$ppid2=$pid2+1;
						
						$paquery2="insert into t_received_det values('$ppid2','$awb','$paya','Credit','$dat')";
						$pasuc2=mysql_query($paquery2);
						if($pasuc2)
						{
						$r2="update t_idgen set f_id='$ppid2' where f_name='t_received_det'";
						$s2=mysql_query($r2);	
						}	
	}
?>