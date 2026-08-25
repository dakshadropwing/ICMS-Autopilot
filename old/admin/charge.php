<?php 
header ("Content-type:text/xml");
include("../connection.php");

		$vid=$_GET['vid'];
		$did=$_GET['did'];
		$cid=$_GET['cid'];
		$wid=$_GET['wid'];
		$sid=$_GET['sid'];
		$rid=$_GET['rid'];
		$zid=$_GET['zid'];
		
		if($rid=='Zone')
		{
		
		
		         /*$ree = "select * from t_agri_details where f_zone_id='$zid' AND f_compan_name='$cid'";
				 $mree = mysql_query($ree);
				 $fete = mysql_fetch_array($mree);
			    $agd = $fete['f_agid'];
		
		  	     $re = "select min(f_weit) AS weit from t_agre_weit where f_agid='$agd' AND f_package = 'NDOX' or f_package = 'DOX'";
				$mre = mysql_query($re);
				$fet = mysql_fetch_array($mre);
				 $wei = $fet['weit'];
				
				
				 $nre="SELECT min(f_weit) AS weit1  FROM t_agre_weit WHERE f_weit>(SELECT min( f_weit)FROM t_agre_weit where (f_package = 'NDOX' or f_package = 'DOX' ))";
				$s=mysql_query($nre);
				$r=mysql_fetch_array($s);
				 $ratemax = $r['weit1'];
				
				
				 $addsel = "select * from t_agre_weit where f_agid='$agd' and f_package='ADDNL'";
				$adquery = mysql_query($addsel);
				$addfet = mysql_fetch_array($adquery);
				 $additional = $addfet['f_rate'];
				
		 
				if($wid<=$wei)
				{ 
					
				  
					 $selrate = "select f_rate from t_agre_weit where f_agid='$agd' and f_package='$sid' and f_weit='$wei'";	 
					$qryrate = mysql_query($selrate);  
					$fetrate = mysql_fetch_array($qryrate);
					 echo $rate = $fetrate['f_rate'];
					
				} 
				elseif($wid>=$wei-1 and $wid<$ratemax and $wei>=0.5)
				{
				$selrate = "select f_rate from t_agre_weit where f_agid='$agd' and f_package='$sid' and f_weit='$wei'";	 
					$qryrate = mysql_query($selrate);  
					$fetrate = mysql_fetch_array($qryrate);
					echo $rate = $fetrate['f_rate'];
					 
					 $intial = ($wid-0.5);
					 $sec = ($intial/0.5)* $additional;
					 echo $tot = $sec + $rate;			
				}
		        elseif($wid>=$ratemax) 
		        {
		              
					 $selrate1 = "select f_rate from t_agre_weit where f_agid='$agd' and f_package='$sid' and f_weit=(select max(f_weit) from t_agre_weit where f_weit<='$wid')";	 
					$qryrate1 = mysql_query($selrate1);  
					$fetrate1 = mysql_fetch_array($qryrate1);
					echo $rate1 = $fetrate1['f_rate']; 
					
					
		        }
				
				else
				{
				  echo "hi";
				}
				
			    $ree = "select * from t_agri_details where f_zone_id='$zid' AND f_compan_name='$cid'";
				 $mree = mysql_query($ree);
				 $fete = mysql_fetch_array($mree);
			   $agd = $fete['f_agid'];
			
			    $are = "select min(f_weit) AS weit from t_agre_weit where f_agid='$agd' AND f_package = '$sid'";
				$amre = mysql_query($are);
				$afet = mysql_fetch_array($amre);
				 $wei =round($afet['weit'],3);
				
			  $anre="SELECT f_weit AS weit1  FROM t_agre_weit WHERE f_weit=(SELECT min( f_weit)FROM t_agre_weit where f_weit>(SELECT f_weit FROM t_agre_weit where f_package = 'ADDNL' AND f_agid='$agd')and f_package = '$sid' AND f_agid='$agd')AND f_agid='$agd'";
				$as=mysql_query($anre);
				$ar=mysql_fetch_array($as);
			    $ratemax = $ar['weit1'];
				
				
				$aaddsel = "select * from t_agre_weit where f_agid='$agd' and f_package='ADDNL'";
				$aadquery = mysql_query($aaddsel);
				$aaddfet = mysql_fetch_array($aadquery);
				$additional = $aaddfet['f_rate'];
				
		 
				if($wid<=$wei)
				{ 
					 
				  
			       $aselrate = "select f_rate from t_agre_weit where f_agid='$agd' and f_package='$sid' and concat(f_weit)=concat('$wei')";	 
					$aqryrate = mysql_query($aselrate);  
					$afetrate = mysql_fetch_array($aqryrate);
					echo $rate = $afetrate['f_rate'];
					
				} 
				elseif($wid>$wei and $wid<0.5)
				{
				
				    	  $aselrate1 = "select f_rate from t_agre_weit where f_agid='$agd' and f_package='$sid' and concat(f_weit)=concat((select min(f_weit) from t_agre_weit where f_weit>='$wid'))";
						 
					$aqryrate1 = mysql_query($aselrate1);  
					$afetrate1 = mysql_fetch_array($aqryrate1);
					echo $rate1 = $afetrate1['f_rate']; 
					
				    	
				}
				elseif($wid>=0.5 and $wid<=$ratemax-1  )
				{
				  if($wid!=0.5){
				  $aselrate1 = "select f_rate from t_agre_weit where f_agid='$agd' and f_package='$sid' and concat(f_weit)=concat((select max(f_weit) from t_agre_weit where f_weit<='$wid' and f_agid='$agd' and f_package='ADDNL'))";
						 
					$aqryrate1 = mysql_query($aselrate1);  
					$afetrate1 = mysql_fetch_array($aqryrate1);
					 $rate1 = $afetrate1['f_rate']; 
					$intial = ($wid-0.5);
					
				    $adselrate1 = "select f_rate from t_agre_weit where f_agid='$agd' and f_package='ADDNL'";
						 
					$adqryrate1 = mysql_query($adselrate1);  
					$adfetrate1 = mysql_fetch_array($adqryrate1);
					 $adrate1 = $adfetrate1['f_rate']; 
					 $sec = ($intial/0.5)* $adrate1;
					 echo $tot = $sec + $rate1;	
					}
					else{
					  $aselrate1 = "select f_rate from t_agre_weit where f_agid='$agd' and f_package='$sid' and concat(f_weit)=concat('$wid')"; 
					$aqryrate1 = mysql_query($aselrate1);  
					$afetrate1 = mysql_fetch_array($aqryrate1);
					echo $rate1 = $afetrate1['f_rate']; 
					 }
				}
		        elseif($wid>$ratemax-1 and $wid<=$ratemax)
		        {
				    if($sid=='NDOX'){
		             if($wid!=$ratemax){
				      $aselrate1 = "select f_rate from t_agre_weit where f_agid='$agd' and f_package='$sid' and concat(f_weit)=concat('$ratemax')"; 
					$aqryrate1 = mysql_query($aselrate1);  
					$afetrate1 = mysql_fetch_array($aqryrate1);
				     echo $rate1 = $afetrate1['f_rate'];
				    }
				   	else{
					   $aselrate1 = "select f_rate from t_agre_weit where f_agid='$agd' and f_package='$sid' and concat(f_weit)=concat('$ratemax')"; 
					$aqryrate1 = mysql_query($aselrate1);  
					$afetrate1 = mysql_fetch_array($aqryrate1);
				    echo $rate1 = $afetrate1['f_rate'];
				     
					} 
				 }
				  else {
				     echo " Change the package type ";
				   } 
					
		        }
				else
		        {
				  $aselrate1 = "select f_rate from t_agre_weit where f_agid='$agd' and f_package='$sid' and concat(f_weit)=concat((select max(f_weit) from t_agre_weit where f_weit<='$wid' and f_agid='$agd'))";						 
					$aqryrate1 = mysql_query($aselrate1);  
					$afetrate1 = mysql_fetch_array($aqryrate1);
					$rate1 = $afetrate1['f_rate']; 
				    echo $mul = ($wid * $rate1);
					
		        }*/
				
				   if($wid <='70')
				   {
				       
					   $ree = "select * from t_agri_details where f_zone_id='$zid' AND f_compan_name='$cid'";
					   $mree = mysql_query($ree);
					   $fete = mysql_fetch_array($mree);
					   $agd = $fete['f_agid'];
					
						$selrate = "select f_rate from t_agre_weit where f_agid='$agd' and f_package='$sid' and f_weit='$wid'";	 
						$qryrate = mysql_query($selrate);  
						$fetrate = mysql_fetch_array($qryrate);
						echo $rate = $fetrate['f_rate'];
					}
					else
					{
					   
					   $ree = "select * from t_agri_details where f_zone_id='$zid' AND f_compan_name='$cid'";
					   $mree = mysql_query($ree);
					   $fete = mysql_fetch_array($mree);
					   $agd = $fete['f_agid'];
					
					  $selrate = "select f_rate from t_agre_weit where f_agid='$agd' and f_package='$sid' and f_weit='$wid' or f_weit=(select max(f_weit) from t_agre_weit where f_weit<='$wid' and f_agid='$agd')";	 
						$qryrate = mysql_query($selrate);  
						$fetrate = mysql_fetch_array($qryrate);
						 $rate = $fetrate['f_rate'];
						
						$res=$rate * $wid;
						echo $res;
					}
				
	    } 	  
		elseif($rid=='Special')
		{
		      /*$aspsel="select * from t_agrecon_details where f_com_name ='$cid' AND f_ven_nam ='$vid' AND f_con_nam ='$did'";
			  $aspqry=mysql_query($aspsel);
			  $sprows=mysql_fetch_array($aspqry);
		      $prid=$sprows['f_agcid'];
			
			    $are = "select min(f_weight) AS weit from t_agree_conprice where f_conid='$prid' AND f_packtyp = '$sid'";
				$amre = mysql_query($are);
				$afet = mysql_fetch_array($amre);
				
			 $wei =round($afet['weit'],3);
				
			   $anre="SELECT f_weight AS weit1  FROM t_agree_conprice WHERE f_weight=(SELECT min( f_weight)FROM t_agree_conprice where f_weight>(SELECT f_weight FROM t_agree_conprice where f_packtyp = 'ADDNL' AND f_conid='$prid')and f_packtyp = '$sid' AND f_conid='$prid')AND f_conid='$prid'";
				$as=mysql_query($anre);
				$ar=mysql_fetch_array($as);
			    $ratemax = $ar['weit1'];
				
				
				$aaddsel = "select * from t_agree_conprice where f_conid='$prid' and f_packtyp='ADDNL'";
				$aadquery = mysql_query($aaddsel);
				$aaddfet = mysql_fetch_array($aadquery);
				 $additional = $aaddfet['f_rate'];
				
		 
				if($wid<=$wei)
				{ 
					 
				  
			       $aselrate = "select f_rate from t_agree_conprice where f_conid='$prid' and f_packtyp='$sid' and concat(f_weight)=concat('$wei')";	 
					$aqryrate = mysql_query($aselrate);  
					$afetrate = mysql_fetch_array($aqryrate);
					echo $rate = $afetrate['f_rate'];
					
				} 
				elseif($wid>$wei and $wid<0.5)
				{
				
				    	$aselrate1 = "select f_rate from t_agree_conprice where f_conid='$prid' and f_packtyp='$sid' and concat(f_weight)=concat((select min(f_weight) from t_agree_conprice where f_weight>='$wid'))";
						 
					$aqryrate1 = mysql_query($aselrate1);  
					$afetrate1 = mysql_fetch_array($aqryrate1);
					echo $rate1 = $afetrate1['f_rate']; 
					
				    	
				}
				elseif($wid>=0.5 and $wid<=$ratemax-1  )
				{
				  if($wid!=0.5){
				 $aselrate1 = "select f_rate from t_agree_conprice where f_conid='$prid' and f_packtyp='$sid' and concat(f_weight)=concat((select max(f_weight) from t_agree_conprice where f_weight<='$wid' and f_conid='$prid' and f_packtyp='ADDNL'))";
						 
					$aqryrate1 = mysql_query($aselrate1);  
					$afetrate1 = mysql_fetch_array($aqryrate1);
					 $rate1 = $afetrate1['f_rate']; 
					$intial = ($wid-0.5);
					
				    $adselrate1 = "select f_rate from t_agree_conprice where f_conid='$prid' and f_packtyp='ADDNL'";
						 
					$adqryrate1 = mysql_query($adselrate1);  
					$adfetrate1 = mysql_fetch_array($adqryrate1);
					 $adrate1 = $adfetrate1['f_rate']; 
					 $sec = ($intial/0.5)* $adrate1;
					 echo $tot = $sec + $rate1;	
					}
					else{
					 $aselrate1 = "select f_rate from t_agree_conprice where f_conid='$prid' and f_packtyp='$sid' and concat(f_weight)=concat('$wid')"; 
					$aqryrate1 = mysql_query($aselrate1);  
					$afetrate1 = mysql_fetch_array($aqryrate1);
					echo $rate1 = $afetrate1['f_rate']; 
					 }
				}
		        elseif($wid>$ratemax-1 and $wid<=$ratemax)
		        {
				    if($sid=='NDOX'){
		             if($wid!=$ratemax){
				     $aselrate1 = "select f_rate from t_agree_conprice where f_conid='$prid' and f_packtyp='$sid' and concat(f_weight)=concat('$ratemax')"; 
					$aqryrate1 = mysql_query($aselrate1);  
					$afetrate1 = mysql_fetch_array($aqryrate1);
				     echo $rate1 = $afetrate1['f_rate'];
				    }
				   	else{
					  $aselrate1 = "select f_rate from t_agree_conprice where f_conid='$prid' and f_packtyp='$sid' and concat(f_weight)=concat('$ratemax')"; 
					$aqryrate1 = mysql_query($aselrate1);  
					$afetrate1 = mysql_fetch_array($aqryrate1);
				    $rate1 = $afetrate1['f_rate'];
				    echo $mul = ($wid * $rate1);
					} 
				 }
				  else {
				     echo " Change the package type ";
				   } 
					
		        }
				else
		        {
		  
				
				 $aselrate1 = "select f_rate from t_agree_conprice where f_conid='$prid' and f_packtyp='$sid' and concat(f_weight)=concat((select max(f_weight) from t_agree_conprice where f_weight<='$wid' and f_conid='$prid'))";
						 
					$aqryrate1 = mysql_query($aselrate1);  
					$afetrate1 = mysql_fetch_array($aqryrate1);
					$rate1 = $afetrate1['f_rate']; 
				    echo $mul = ($wid * $rate1);
					
		        }
			*/
			
			 $aspsel="select * from t_agrecon_details where f_com_name ='$cid' AND f_ven_nam ='$vid' AND f_con_nam ='$did'";
			  $aspqry=mysql_query($aspsel);
			  $sprows=mysql_fetch_array($aspqry);
		     $prid=$sprows['f_agcid'];
			
			    $are = "select min(f_weight) AS weit from t_agree_conprice where f_conid='$prid' AND f_packtyp = '$sid'";
				$amre = mysql_query($are);
				$afet = mysql_fetch_array($amre);
				 $wei =round($afet['weit'],3);
				
			$anre="SELECT f_weight AS weit1  FROM t_agree_conprice WHERE f_weight=(SELECT min( f_weight)FROM t_agree_conprice where f_weight>(SELECT f_weight FROM t_agree_conprice where f_packtyp = 'ADDNL' AND f_conid='$prid')and f_packtyp = '$sid' AND f_conid='$prid')AND f_conid='$prid' AND f_packtyp='$sid'";
				$as=mysql_query($anre);
				$ar=mysql_fetch_array($as);
			     $ratemax = $ar['weit1'];
				
				
				$aaddsel = "select * from t_agree_conprice where f_conid='$prid' and f_packtyp='ADDNL'";
				$aadquery = mysql_query($aaddsel);
				$aaddfet = mysql_fetch_array($aadquery);
				 $additional = $aaddfet['f_rate'];
				
		        if($vid!="aramex"){
				
				  if($wid<=$wei)
				 { 			  
			       $aselrate = "select f_rate from t_agree_conprice where f_conid='$prid' and f_packtyp='$sid' and concat(f_weight)=concat('$wei')";	 
					$aqryrate = mysql_query($aselrate);  
					$afetrate = mysql_fetch_array($aqryrate);
					echo $rate = $afetrate['f_rate'];					
				 } 
				elseif($wid>$wei and $wid<=0.5)
				{				
				    	$aselrate1 = "select f_rate from t_agree_conprice where f_conid='$prid' and f_packtyp='$sid' and concat(f_weight)=concat((select min(f_weight) from t_agree_conprice where f_weight>='$wid'))";						 
					$aqryrate1 = mysql_query($aselrate1);  
					$afetrate1 = mysql_fetch_array($aqryrate1);
					echo $rate1 = $afetrate1['f_rate']; 				    	
				}
				elseif($wid>=0.5 and $wid<=$ratemax-1)
				{				  
				
				 $aselrate1 = "select f_rate from t_agree_conprice where f_conid='$prid' and f_packtyp='$sid' and concat(f_weight)=concat((select max(f_weight) from t_agree_conprice where f_weight<='$wid' and f_conid='$prid' and f_packtyp='ADDNL'))";						 
					$aqryrate1 = mysql_query($aselrate1);  
					$afetrate1 = mysql_fetch_array($aqryrate1);
					 $rate1 = $afetrate1['f_rate']; 
					$intial = ($wid-0.5);					
				    $adselrate1 = "select f_rate from t_agree_conprice where f_conid='$prid' and f_packtyp='ADDNL'";						 
					$adqryrate1 = mysql_query($adselrate1);  
					$adfetrate1 = mysql_fetch_array($adqryrate1);
					 $adrate1 = $adfetrate1['f_rate']; 
					 $sec = ($intial/0.5)* $adrate1;
					 echo  $tot = $sec + $rate1;	
				 
				}
		        elseif($wid>$ratemax-1 and $wid<=$ratemax)
				
		        {
				  
				  $aselrate1 = "select f_rate from t_agree_conprice where f_conid='$prid' and f_packtyp='$sid' and concat(f_weight)=concat('$ratemax')"; 
					$aqryrate1 = mysql_query($aselrate1);  
					$afetrate1 = mysql_fetch_array($aqryrate1);
				    $rate1 = $afetrate1['f_rate'];
				    echo $mul = ($wid * $rate1);				 
		        }
				elseif($wid>0.5 and $wid<3 and $sid='DOX')
				{
 $aselrate1 = "select f_rate from t_agree_conprice where f_conid='$prid' and f_packtyp='$sid' and concat(f_weight)=concat((select max(f_weight) from t_agree_conprice where f_weight<='$wid' and f_conid='$prid' and f_packtyp='ADDNL'))";
						 
					$aqryrate1 = mysql_query($aselrate1);  
					$afetrate1 = mysql_fetch_array($aqryrate1);
					 $rate1 = $afetrate1['f_rate']; 
					$intial = ($wid-0.5);
					
				    $adselrate1 = "select f_rate from t_agree_conprice where f_conid='$prid' and f_packtyp='ADDNL'";
						 
					$adqryrate1 = mysql_query($adselrate1);  
					$adfetrate1 = mysql_fetch_array($adqryrate1);
					 $adrate1 = $adfetrate1['f_rate']; 
					 $sec = ($intial/0.5)* $adrate1;
					 echo $tot = $sec + $rate1;	
					}				
				else
		        {	  
				
				 $aselrate1 = "select f_rate from t_agree_conprice where f_conid='$prid' and f_packtyp='$sid' and concat(f_weight)=concat((select max(f_weight) from t_agree_conprice where f_weight<='$wid' and f_conid='$prid'))";
						 
					$aqryrate1 = mysql_query($aselrate1);  
					$afetrate1 = mysql_fetch_array($aqryrate1);
					$rate1 = $afetrate1['f_rate']; 
				    echo $mul = ($wid * $rate1);
					
		        }
				
				}
				else{
				  if($wid<=$wei)
				{ 			  
			       $aselrate = "select f_rate from t_agree_conprice where f_conid='$prid' and f_packtyp='$sid' and concat(f_weight)=concat('$wei')";	 
					$aqryrate = mysql_query($aselrate);  
					$afetrate = mysql_fetch_array($aqryrate);
					echo $rate = $afetrate['f_rate'];					
				} 
				elseif($wid>$wei and $wid<=0.5)
				{				
				    	$aselrate1 = "select f_rate from t_agree_conprice where f_conid='$prid' and f_packtyp='$sid' and concat(f_weight)=concat((select min(f_weight) from t_agree_conprice where f_weight>='$wid'))";						 
					$aqryrate1 = mysql_query($aselrate1);  
					$afetrate1 = mysql_fetch_array($aqryrate1);
					echo $rate1 = $afetrate1['f_rate']; 				    	
				}
				elseif($wid>=0.5 and $wid<=5)
				{				  
				 $aselrate1 = "select f_rate from t_agree_conprice where f_conid='$prid' and f_packtyp='$sid' and concat(f_weight)=concat((select max(f_weight) from t_agree_conprice where f_weight<='$wid' and f_conid='$prid' and f_packtyp='ADDNL'))";						 
					$aqryrate1 = mysql_query($aselrate1);  
					$afetrate1 = mysql_fetch_array($aqryrate1);
					 $rate1 = $afetrate1['f_rate']; 
					$intial = ($wid-0.5);					
				    $adselrate1 = "select f_rate from t_agree_conprice where f_conid='$prid' and f_packtyp='ADDNL'";						 
					$adqryrate1 = mysql_query($adselrate1);  
					$adfetrate1 = mysql_fetch_array($adqryrate1);
					 $adrate1 = $adfetrate1['f_rate']; 
					 $sec = ($intial/0.5)* $adrate1;
					 echo  $tot = $sec + $rate1;	
				 
				}
		        elseif($wid>5 and $wid<=$ratemax)
		        {
				  
				  $aselrate1 = "select f_rate from t_agree_conprice where f_conid='$prid' and f_packtyp='$sid' and concat(f_weight)=concat('$ratemax')"; 
					$aqryrate1 = mysql_query($aselrate1);  
					$afetrate1 = mysql_fetch_array($aqryrate1);
				    $rate1 = $afetrate1['f_rate'];
				    echo $mul = ($wid * $rate1);				 
		        }
				elseif($wid>0.5 and $wid<3 and $sid='DOX')
				{
 $aselrate1 = "select f_rate from t_agree_conprice where f_conid='$prid' and f_packtyp='$sid' and concat(f_weight)=concat((select max(f_weight) from t_agree_conprice where f_weight<='$wid' and f_conid='$prid' and f_packtyp='ADDNL'))";
						 
					$aqryrate1 = mysql_query($aselrate1);  
					$afetrate1 = mysql_fetch_array($aqryrate1);
					 $rate1 = $afetrate1['f_rate']; 
					$intial = ($wid-0.5);
					
				    $adselrate1 = "select f_rate from t_agree_conprice where f_conid='$prid' and f_packtyp='ADDNL'";
						 
					$adqryrate1 = mysql_query($adselrate1);  
					$adfetrate1 = mysql_fetch_array($adqryrate1);
					 $adrate1 = $adfetrate1['f_rate']; 
					 $sec = ($intial/0.5)* $adrate1;
					 echo $tot = $sec + $rate1;	
					}				
				else
		        {	  
				
				 $aselrate1 = "select f_rate from t_agree_conprice where f_conid='$prid' and f_packtyp='$sid' and concat(f_weight)=concat((select max(f_weight) from t_agree_conprice where f_weight<='$wid' and f_conid='$prid'))";
						 
					$aqryrate1 = mysql_query($aselrate1);  
					$afetrate1 = mysql_fetch_array($aqryrate1);
					$rate1 = $afetrate1['f_rate']; 
				    echo $mul = ($wid * $rate1);
					
		        }
				
			}
        
		}
			
	

		 
?>