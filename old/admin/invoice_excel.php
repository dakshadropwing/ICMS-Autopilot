<?php
@session_start();
@header('Content-Type: application/vnd.ms-excel; charset=iso-8859-1');
@header("Content-Disposition: attachment; filename=\"Invoice.xls\"");
$search2 = $_SESSION['qry4'];
 ?>
<?php 
					include('../connection.php'); @session_start();
					/*****Table shows only when update button would be clicked ******/
					
				
					$search_qry=mysql_query($search2);
                    
					$rw=mysql_num_rows($search_qry);
					if($rw>0)
					{
  					?>
<link href="stylesheet1.css" rel="stylesheet" type="text/css" />

<link href="stylesheet.css" rel="stylesheet" type="text/css" />
<table width="100%" border="0" cellspacing="0" cellpadding="0" id="inv">
  <tr>
    <td align="center" valign="top"><table width="98%" border="0" align="center" cellpadding="0" cellspacing="0" style="border:1px solid #cccccc;" >
      <tr>
        <td height="180" colspan="12" align="center" valign="top" class="formtxt"><!--<img src="images/new_ico/logo_1.jpg" alt="" width="202" height="65" align="center">-->
        <br/>
        <span class="formtxt">	1A/1,IST FLOOR,RAM MANSION<br>
			363,PANTHEON ROAD<br>
			NEAR CO OPTEX<br>
			EGMORE CHENNAI-600008<br>
			PH:43508196/45508124<br>
        </span>        </td>
      </tr>
      <tr>
        <td height="30" colspan="12" align="center" valign="top" class="tttxp"><hr /></td>
        </tr>
      <tr>
        <td width="8%" align="center" valign="top" class="tttxp"><span class="formtxt">Sl.No</span></td>
        <td width="8%" align="center" valign="top" class="tttxp">Awb No</td>
        <td width="8%" align="center" valign="top" class="tttxp">Invoice No</td>
        <td width="10%" height="30" align="center" valign="top" class="tttxp">Company</td>
        <td width="8%" height="30" align="center" valign="top" class="tttxp">Origin</td>
        <td width="10%" height="30" align="center" valign="top" class="tttxp">Destination</td>
        <td width="7%" height="30" align="center" valign="top" class="tttxp">Package</td>
        <td width="11%" height="30" align="center" valign="top" class="tttxp">Booking Date</td>
        <td width="11%" align="center" valign="top" class="tttxp">Consinee Name</td>
        <td width="10%" align="center" valign="top" class="tttxp">Vendor</td>
        <td width="8%" align="center" valign="top" class="tttxp">Weight</td>
        <td width="9%" align="center" valign="top" class="tttxp">Total</td>
      </tr>
      <?php
			
			    $xx=1;
				while($rows=mysql_fetch_array($search_qry))
						{				
		        $xxx=$xx++;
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
			?>
      <tr>
        <td align="center" valign="middle" class="tttxppp"><?php echo $xxx;?></td>
        <td align="center" valign="middle" class="tttxppp"><?php echo $aa;?></td>
        <td align="center" valign="middle" class="tttxppp"><?php echo $invoi;?></td>
        <td height="30" align="center" valign="middle" class="tttxppp"><?php echo $company;?></td>
        <td height="30" align="center" valign="middle" class="tttxppp"><?php echo $ori;?></td>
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
        <td height="30" align="center" valign="middle" class="tttxppp"><?php echo $sr;?></td>
        <td height="30" align="center" valign="middle" class="tttxppp"><?php echo $pac;?></td>
        <td height="30" align="center" valign="middle" class="tttxppp"><?php echo $dat;?></td>
        <td height="30" align="center" valign="middle" class="tttxppp"><?php echo $cons;?></td>
        <td height="30" align="center" valign="middle" class="tttxppp"><?php echo $ven;?></td>
        <td height="30" align="center" valign="middle" class="tttxppp"><?php echo $wei;?></td>
        <td height="30" align="center" valign="middle" class="tttxppp"><?php echo $tot;?></td>
      </tr>
      <?php
			
			}
			?>
    </table></td>
  </tr>
  <tr>
    <td height="30" align="center" valign="middle">
    <?php
                        }
						// rw if 
                        else// rw else
                        {
                        echo "No Records Are Found";
                        }
                                                ?></td>
  </tr>
  
</table>
<input type="submit" name="back" id="back" value="Back" onclick="javascript: history.go(-1)" />
<a href="invoice_excel.php"><input type="submit" name="ec" id="ec" value="Excel" /></a>
