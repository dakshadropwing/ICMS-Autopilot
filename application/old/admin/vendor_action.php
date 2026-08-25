<?php
include('../connection.php');

if(isset($_REQUEST['zonesubmit']))
{

		$veqry="select * from t_idgen where f_name='t_vendor'";
		$veqr=mysql_query($veqry);
		$res=mysql_fetch_array($veqr);
		$veid=$res['f_id'];
		$ve_id=$veid+1;	
		
		$raqry="select * from t_idgen where f_name='t_rate'";
		$raqr=mysql_query($raqry);
		$rares=mysql_fetch_array($raqr);
		$raid=$rares['f_id'];
		$ra_id=$raid+1;		
		
		
	  
			$name=$_REQUEST['vname'];
			$nename=$_REQUEST['nvend'];
			$fuel=$_REQUEST['fcharge'];
			$pri=$_REQUEST['pricedet'];
						
			
			
			
			if($name=="other")
			
			{
						 $item_sql="insert into t_vendor_details values('$ve_id','$nename','$fuel')";
						 $item_qry=mysql_query($item_sql);
							 if($item_qry)
							 {
								mysql_query("UPDATE t_idgen SET f_id='$ve_id' WHERE f_name='t_vendor'");	
							 }
						
						 $itemrate="insert into t_rate_details values('$ra_id','$ve_id','$pri')";
						 $itrate=mysql_query($itemrate);			
							 if($itrate)
							 {
								mysql_query("UPDATE t_idgen SET f_id='$ra_id' WHERE f_name='t_rate'");	
							 }
						 
							if($pri=="Zone")
								{	
									$zoneaddRows=isset($_POST['zoneaddrow'])?$_POST['zoneaddrow']:'';	
									
									for($i=1;$i<=$zoneaddRows;$i++)
									
									{
										$zoqry="select * from t_idgen where f_name='t_zone'";
										$zoqr=mysql_query($zoqry);
										$zores=mysql_fetch_array($zoqr);
										$zoid=$zores['f_id'];
										$zo_id=$zoid+1;	  
										
										$itemsql="insert into t_zone_details values('$zo_id','$ra_id','".$_POST['zone_'.$i]."')";
										$itemqry=mysql_query($itemsql);
										
										if($itemqry)
										
										{
											mysql_query("update t_idgen set f_id='$zo_id' where f_name ='t_zone'");	
										
										}
									}
								}
								
			}	
			else
			{
				               
				  
				  $itemrate="insert into t_rate_details values('$ra_id','$name','$pri')";
				  $itrate=mysql_query($itemrate);			
					 if($itrate)
					 {
						mysql_query("UPDATE t_idgen SET f_id='$ra_id' WHERE f_name='t_rate'");	
					 }
				 
				  	if($pri=="Zone")
						{	
							$zoneaddRows=isset($_POST['zoneaddrow'])?$_POST['zoneaddrow']:'';	
							
							for($i=1;$i<=$zoneaddRows;$i++)
							
							{
								$zoqry="select * from t_idgen where f_name='t_zone'";
								$zoqr=mysql_query($zoqry);
								$zores=mysql_fetch_array($zoqr);
								$zoid=$zores['f_id'];
								$zo_id=$zoid+1;	  
								
								 $itemsql="insert into t_zone_details values('$zo_id','$ra_id','".$_POST['zone_'.$i]."')";
								$itemqry=mysql_query($itemsql);
								
								if($itemqry)
								
								{
									mysql_query("update t_idgen set f_id='$zo_id' where f_name ='t_zone'");	
								
								}
							}
                        }
						
						
			}		 	 
}

if(isset($_REQUEST['countrysubmit']))
{

		$veqry="select * from t_idgen where f_name='t_vendor'";
		$veqr=mysql_query($veqry);
		$res=mysql_fetch_array($veqr);
		$veid=$res['f_id'];
		$ve_id=$veid+1;	
		
		$raqry="select * from t_idgen where f_name='t_rate'";
		$raqr=mysql_query($raqry);
		$rares=mysql_fetch_array($raqr);
		$raid=$rares['f_id'];
		$ra_id=$raid+1;		
		
		
	  
			$name=$_REQUEST['vname'];
			$nename=$_REQUEST['nvend'];
			$fuel=$_REQUEST['fcharge'];
			$pri=$_REQUEST['pricedet'];
						
			
			
			
			if($name=="other")
			
			{
						$item_sql="insert into t_vendor_details values('$ve_id','$nename','$fuel')";
						 $item_qry=mysql_query($item_sql);
							 if($item_qry)
							 {
								mysql_query("UPDATE t_idgen SET f_id='$ve_id' WHERE f_name='t_vendor'");	
							 }
						
						 $itemrate="insert into t_rate_details values('$ra_id','$ve_id','$pri')";
						 $itrate=mysql_query($itemrate);			
							 if($itrate)
							 {
								mysql_query("UPDATE t_idgen SET f_id='$ra_id' WHERE f_name='t_rate'");	
							 }
						 
							if($pri=="Special")
								{
								  $counaddRows=isset($_POST['counaddrow'])?$_POST['counaddrow']:'';	
									
									for($i=1;$i<=$counaddRows;$i++)
									
									{
										$coqry="select * from t_idgen where f_name='t_country'";
										$coqr=mysql_query($coqry);
										$cores=mysql_fetch_array($coqr);
										$coid=$cores['f_id'];
										$co_id=$coid+1;	  
										
										$itemsql="insert into t_country values('$co_id','$ra_id','".$_POST['coun_'.$i]."','Active')";
										$itemqry=mysql_query($itemsql);
										
										if($itemqry)
										
										{
											mysql_query("update t_idgen set f_id='$co_id' where f_name ='t_country'");	
										
										}
							       }
					           }
			}	
			else
			{
				  $itemrate="insert into t_rate_details values('$ra_id','$name','$pri')";
				 $itrate=mysql_query($itemrate);			
					 if($itrate)
					 {
						mysql_query("UPDATE t_idgen SET f_id='$ra_id' WHERE f_name='t_rate'");	
					 }
				 
				  		if($pri=="Special")
						{
						   $counaddRows=isset($_POST['counaddrow'])?$_POST['counaddrow']:'';	
									
									for($i=1;$i<=$counaddRows;$i++)
									
									{
										$coqry="select * from t_idgen where f_name='t_country'";
										$coqr=mysql_query($coqry);
										$cores=mysql_fetch_array($coqr);
										$coid=$cores['f_id'];
										$co_id=$coid+1;	  
										
										$itemsql="insert into t_country values('$co_id','$ra_id','".$_POST['coun_'.$i]."','Active')";
										$itemqry=mysql_query($itemsql);
										
										if($itemqry)
										
										{
											mysql_query("update t_idgen set f_id='$co_id' where f_name ='t_country'");	
										
										}
							       }
						}
			}		 	 
}
?>