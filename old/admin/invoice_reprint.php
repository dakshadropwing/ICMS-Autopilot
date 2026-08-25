<?php
@session_start();
include('../connection.php');
 
?>
<style type="text/css">
<!--
.style5 {font-size: 18px}
.style6 {
	font-size: 24px;
	font-weight: bold;
}
-->
</style>
<script type="text/javascript" language="javascript">
       function CallPrint()
       {         
	  // alert("very bad");                                                                           
         var answer = confirm("Do You Want to Print The Case?");
         if (answer)
         {                                                                          
                 var prtContent = document.getElementById('ram');                                                                          
                 var WinPrint = window.open('','','left=0,top=0,width=900,height=700,toolbar=0,scrollbars=0,status=0');
                 WinPrint.document.write(prtContent.innerHTML);                                                                          
                 WinPrint.document.close();                                                                          
                 WinPrint.focus();                                                                          
                 WinPrint.print();                                                                          
         }
         }
</script>
<?php	
                       
					  $awno=$_REQUEST['awbno'];
					 
					
	$search2 = "select sh.*,inv.*,aw.*,cu.*,ve.* from t_ship_details AS sh LEFT JOIN t_invoice AS inv ON sh.f_inno=inv.f_invno LEFT JOIN t_country AS aw ON aw.f_counid=sh.f_destination LEFT JOIN t_cust_details AS cu ON cu.f_cust_id=sh.f_company LEFT JOIN t_vendor_details AS ve ON ve.f_vendor_id=sh.f_vendornam where sh.f_inno='$awno'";
	 
	 $query = mysql_query($search2); 
	 $_SESSION['qrya'] = $search2;
				//$search = "select sh.*,inv.* from t_ship_details AS sh LEFT JOIN t_invoice AS inv ON sh.f_company=inv.f_companyname  where sh.f_ship_id!=''";
				 //$search = "select sh.*,inv.* from t_ship_details AS sh LEFT JOIN t_invoice AS inv ON sh.f_awb_no=inv.f_awbno  where sh.f_ship_id!=''";
					
					// $search;
					/*$search_qry=mysql_query($search2);
                    $_SESSION['qrya'] = $search2;
					$rw=mysql_num_rows($search_qry);
					if($rw>0)
					{*/
  					?>
			
						

<link href="stylesheet.css" rel="stylesheet" type="text/css" />
<body onLoad="valuetote();">
<table width="1055" border="1" align="center" cellpadding="0" cellspacing="0" bordercolor="#000000">
<tr><td width="1053"><table align="left" width="100%" cellpadding="0" cellspacing="0" id="ram">
<tr>
  <td align="left" valign="middle">  
	  <table align="center" width="1043" cellpadding="0" cellspacing="0">
      	<tr>   	      
   	      <td colspan="7" align="center" valign="middle"><img src="images/new_ico/logo_1.jpg" width="202" height="65" style="padding:5px 0 0 5px;" /><br/>
<span class="formtxt">            1A/1,IST FLOOR,RAM MANSION<br />
   	          363,PANTHEON ROAD<br />
   	          NEAR CO OPTEX<br />
   	          EGMORE CHENNAI-600008<br />
   	          PH:43508196/45508124<br />
</span></td>   	      
        </tr>
   	    <tr>
   	      <td colspan="7" align="center" valign="middle" class="style6"><hr/></td>
 	      </tr>
   	    <tr>   	      
   	      <td colspan="7" align="center" valign="middle" class="style6">Invoice</td>   	      
        </tr>
        <tr>
          <td>&nbsp;</td>
          <td>&nbsp;</td></tr>
   	    <tr>
        <?php
		   $fetch = mysql_fetch_array($query);
		   $comp = $fetch['f_comp_name'];
		 $invoi=$fetch['f_invno'];
		 ?>
   	      <td width="34">&nbsp;</td>
        	<td width="146" height="30"><span class="style5">Company Name</span></td>
       	  <td width="345"><?php echo $comp; ?></td>
   	      <td width="109">&nbsp;</td>
       	    <td width="101" align="left" valign="middle"><span class="style5">Invoice No</span></td>
   	      <td width="154"><?php echo $invoi; ?></td>
   	      <td width="152">&nbsp;</td>
   	    </tr>
   	    <!--<tr>
   	      <td>&nbsp;</td>
   	      
   	      <td height="30"><span class="style5">Address</span></td>
   	      <td><?php /*?><?php echo $addr;?><?php */?></td>
          <td>&nbsp;</td>
          <td align="left" valign="middle"><span class="style5">Date</span></td>
          <td><?php /*?><?php echo $dat; ?><?php */?></td>
          <td>&nbsp;</td>
   	    </tr>-->
   	    <tr>
   	      <td>&nbsp;</td>   	     
   	      <td height="30">&nbsp;</td>
   	      <td colspan="5">&nbsp;</td>         
   	    </tr>   	     	   
        </table>        </td>
</tr>
<tr>
  <td align="left" valign="middle">
  <table align="center" width="100%" cellspacing="1" cellpadding="1" border="1">    
        <tr bgcolor="#CCCCCC">
          <td width="6%" height="30" align="left" valign="middle"><span class="style5">S.No</span></td>
          <td width="16%" height="30" align="left" valign="middle"><span class="style5">Booking Date</span></td>
          <td width="9%" align="left" valign="middle"><span class="style5">Awb</span></td>
          <td width="9%" align="left" valign="middle"><span class="style5">Weight</span></td>
          <td width="9%" align="left" valign="middle"><span class="style5">Origin</span></td>
          <td width="11%" align="left" valign="middle"><span class="style5">Destination</span></td>
          <td width="11%" align="left" valign="middle"><span class="style5">Amt</span></td>
          <td width="13%" align="left" valign="middle"><span class="style5">Fuel charge</span></td>
          <td width="16%" align="left" valign="middle"><span class="style5">Amount</span></td>
        </tr>
        <!--<tr><td colspan="7"><hr /></td></tr>-->
    <?php   
			
			$m=1;
			$search3 = "select sh.*,inv.*,aw.*,cu.*,ve.* from t_ship_details AS sh LEFT JOIN t_invoice AS inv ON sh.f_inno=inv.f_invno LEFT JOIN t_country AS aw ON aw.f_counid=sh.f_destination LEFT JOIN t_cust_details AS cu ON cu.f_cust_id=sh.f_company LEFT JOIN t_vendor_details AS ve ON ve.f_vendor_id=sh.f_vendornam where sh.f_inno='$awno'";
	 
	 $query3 = mysql_query($search3); 
	  $_SESSION['qryz1'] = $search3;
			while($rows=mysql_fetch_array($query3))
						{				
		      //  $xxx=$xx++;
				$aa=$rows['f_awb_no'];
				$invoi=$rows['f_invno'];
				$company=$rows['f_comp_name'];
				$ori=$rows['f_origin'];
				$dest=$rows['f_destination'];
				$charg=$rows['f_charged_weight'];
				$dat=$rows['f_booking_date'];
				$pac=$rows['f_stuff_type'];
				$cons=$rows['f_consignee_name'];
				$ven=$rows['f_vendor'];
				$wei=$rows['f_charged_weight'];
				$tot=$rows['f_total_amount'];
			    $cid=$rows['f_ship_id'];
				$ra=$rows['f_rateby'];
				$tamo=$rows['f_charge'];
				$fc=$rows['f_fuelcharge'];
                 $tot=$rows['f_total'];
			   $dty=$rows['f_duty'];
			   $othr=$rows['f_othrch'];
			   $discnt=$rows['f_discoun'];
			   $gran=$rows['f_grtotal'];
			   $gran2=$rows['f_tot'];
			   $lasttot=$rows['f_lasttot'];
				$dat=$rows['f_indate']; 			
				$totvalue=($tamo*($fc/100))+$tamo;							
								?>
						  

    <tr>
      <td height="15"><?php echo $m;?></td>
      <td height="30"><?php echo $dat;?></td>
      <td><?php echo $aa;?></td>
      <td><?php echo $wei;?></td>
      <td><?php echo $ori;?></td>
      <?php
												       if($ra=="Zone")
													   {
													      
													       $sel = "select * from t_zone_country where f_conid='$dest'";
														   $fet = mysql_query($sel);
														   $fetc = mysql_fetch_array($fet);
														   $sr=$fetc['f_zocountry'];
												              
												     }
                                                       elseif($ra=="Special")
													   {
													      
													       $sel1 = "select * from t_country where f_counid='$dest'";
														   $fet1 = mysql_query($sel1);
														   $fetc1 = mysql_fetch_array($fet1); 
														   $sr=$fetc1['f_country']; 
														  } 
														  ?>
      <td><?php echo $sr;?></td>
      <td><?php echo $tamo;?></td>
       <td><?php echo $fc;?></td>
      <td>&nbsp;&nbsp;&nbsp;<?php echo $totvalue;?></td>
      
   <!-- </tr><tr><td colspan="7"><hr /></td></tr>-->
    <?php $m++;
	}
	// } 
	 
	?> 
     <?php 
	  		$selecttax="select * from t_tax_details";
			$taxqry = mysql_query($selecttax);
			$taxfetch = mysql_fetch_array($taxqry);
			$sertax=$taxfetch['f_percent'];
			
			 $servicetax=($tot*($sertax/100));
			 $gtot=$servicetax+$tot;
	  ?> 
    	<tr>
    	  <td height="30" colspan="8" align="right" valign="middle" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">&nbsp;</td>
    	  <td style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">&nbsp;</td>
  	  </tr>
    	<tr>
    	  <td height="30" colspan="8" align="right" valign="middle" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">&nbsp;</td>
    	  <td style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">&nbsp;</td>
  	  </tr>
    	<tr>
    	  <td height="30" colspan="8" align="right" valign="middle" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">&nbsp;</td>
    	  <td style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">&nbsp;</td>
  	  </tr>
    	<tr>
    	  <td height="30" colspan="8" align="right" valign="middle" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">&nbsp;</td>
    	  <td style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">&nbsp;</td>
  	  </tr>
    	<tr>
    	  <td height="30" colspan="8" align="right" valign="middle" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">&nbsp;</td>
    	  <td style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">&nbsp;</td>
  	  </tr>
    	<tr>
    	  <td height="30" colspan="8" align="right" valign="middle" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">&nbsp;</td>
    	  <td style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">&nbsp;</td>
  	  </tr>
    	<tr>
    	  <td height="30" colspan="8" align="right" valign="middle" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">&nbsp;</td>
    	  <td style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">&nbsp;</td>
  	  </tr>
    	<tr>
    	  <td height="30" colspan="8" align="right" valign="middle" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">&nbsp;</td>
    	  <td style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">&nbsp;</td>
  	  </tr>
    	<tr>
    	  <td height="30" colspan="8" align="right" valign="middle" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">&nbsp;</td>
    	  <td style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">&nbsp;</td>
  	  </tr>
    	<tr>
    	  <td height="30" colspan="8" align="right" valign="middle" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">&nbsp;</td>
    	  <td style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">&nbsp;</td>
  	  </tr>
    	<tr>
    	  <td height="30" colspan="8" align="right" valign="middle" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">&nbsp;</td>
    	  <td style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">&nbsp;</td>
  	  </tr>
    	<tr>
    	  <td height="30" colspan="7" align="right" valign="middle" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">&nbsp;</td>
    	  <td height="30" align="left" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">Total</td>
    	  <td style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;"><?php echo $gran;?></td>
  	  </tr>
    	<tr>
    	  <td height="30" colspan="7" align="right" valign="middle" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">&nbsp;</td>
    	  <td height="30" align="left" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">Duty</td>
    	  <td style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;"><?php echo $dty;?></td>
  	  </tr>
    	<tr>
    	  <td height="30" colspan="7" align="right" valign="middle" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">&nbsp;</td>
    	  <td height="30" align="left" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">Other Charge</td>
    	  <td style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;"><?php echo $othr;?></td>
  	  </tr>
    	<tr>
    	  <td height="30" colspan="7" align="right" valign="middle" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">&nbsp;</td>
    	  <td height="30" align="left" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">Discount</td>
    	  <td style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;"><?php echo $discnt;?></td>
  	  </tr>
    	<tr>
    	  <td height="30" colspan="7" align="right" valign="middle" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">&nbsp;</td>
    	  <td height="30" align="left" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">Grand Total</td>
    	  <td style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;"><?php echo $gran2;?></td>
  	  </tr> 
      <tr>        
        <td height="30" colspan="7" align="right" valign="middle" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">&nbsp;&nbsp;</td>
         <td width="13%" height="30" align="left" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">&nbsp;&nbsp;Service Tax&nbsp;&nbsp;</td>
        <td width="16%" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">&nbsp;&nbsp;<?php echo $servicetax;?></td>        
      </tr>
        
      <tr>        
        <td height="30" colspan="8" align="right" valign="middle" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;"> Total&nbsp;&nbsp;&nbsp;&nbsp;</td>
        <td width="16%" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">&nbsp;&nbsp;&nbsp;<?php echo $lasttot; ?></td>        
      </tr>
      <?php

// include class
include("Numbers/Words.php");

// create object
$nw = new Numbers_Words();

// convert to string


?>
      <tr>
        <td height="30" colspan="9" align="center" valign="middle" class="style5"><?php echo $nw->toWords($lasttot);?></td>
        </tr>
      <tr> 
    	 <td height="30" colspan="7" align="right" valign="middle">&nbsp;</td>       
        <td height="30" colspan="2" align="center" valign="middle" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">FOR UNIVERSAL WORLDWIDE EXPRESS</td>
      </tr>
      <tr>        
        <td align="right" valign="middle" colspan="7">&nbsp;</td>
        <td height="40" colspan="2">&nbsp;</td>        
      </tr> 
      <tr>        
        <td align="right" valign="middle" colspan="7">&nbsp;</td>
        <td height="30" colspan="2" align="center" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">Authorized Signature</td>        
      </tr> 
    </table>
  </td>
</tr>
  </table></td></tr>
   <tr><td>&nbsp;</td></tr>
  <tr>             
    <td height="50" colspan="6" align="center" valign="middle">If in discrepancy in bill please intimate us with in two days from recipt of bill after no claim will be accepted.</td>
  </tr>
</table>
<input type="submit" name="print" id="print" value="Print" onClick="CallPrint();" />
<input type="submit" name="back" id="back" value="Back" onClick="javascript: history.go(-1)" />
<a href="invoice_excel1.php"><input type="submit" name="ec" id="ec" value="Excel" /></a>
</body></html>