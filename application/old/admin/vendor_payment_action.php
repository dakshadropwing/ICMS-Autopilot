<?php
include('../connection.php');

if(isset($_REQUEST['payment_sub']))
{

		$veqry="select * from t_idgen where f_name='t_vendor_pay'";
		$veqr=mysql_query($veqry);
		$res=mysql_fetch_array($veqr);
		$veid=$res['f_id'];
		$ve_id=$veid+1;	
		
		$raqry="select * from t_idgen where f_name='t_pay_venname'";
		$raqr=mysql_query($raqry);
		$rares=mysql_fetch_array($raqr);
		$raid=$rares['f_id'];
		$ra_id=$raid+1;		
		
		
	  
			$name=$_REQUEST['vname'];
			$nename=$_REQUEST['nvend'];
			$inv=$_REQUEST['inno'];
			$tot=$_REQUEST['tamount'];
			$che=$_REQUEST['chno'];
			$payam=$_REQUEST['paamoun'];
			$paydat=$_REQUEST['padat'];
			  
			     if($tot>=$payam)   
		         {
			
			       $balan=$tot-$payam;	    
		           $extra=0;
		         }
			     else
		         {
		   
		           $extra=$payam-$tot;
				   $balan=0;	  
		        }
						
			
			
			
			if($name=="other")
			
			{
						 $item_sql="insert into t_pay_venname values('$ra_id','$nename')";
						 $item_qry=mysql_query($item_sql);
							 if($item_qry)
							 {
								mysql_query("UPDATE t_idgen SET f_id='$ra_id' WHERE f_name='t_pay_venname'");	
							 }
						
						   $itemrate="insert into t_vendor_pay values('$ve_id','$ra_id','$inv','$tot','$che','$payam','$balan','$extra','$paydat')";
						    $itrate=mysql_query($itemrate);			
							 if($itrate)
							 {
								mysql_query("UPDATE t_idgen SET f_id='$ve_id' WHERE f_name='t_vendor_pay'");	
							 }
					$re="Record Inserted Successfully...";	 
							
			}	
			else
			{
			
						    $itemrate="insert into t_vendor_pay values('$ve_id','$name','$inv','$tot','$che','$payam','$balan','$extra','$paydat')";
						    $itrate=mysql_query($itemrate);			
							 if($itrate)
							 {
								mysql_query("UPDATE t_idgen SET f_id='$ve_id' WHERE f_name='t_vendor_pay'");	
							 }	
							 $re="Record Inserted Successfully...";	 
			}		 	 
}
